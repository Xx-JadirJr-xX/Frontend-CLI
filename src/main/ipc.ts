import { stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { isAbsolute } from 'node:path';
import { dialog, ipcMain, shell, type BrowserWindow, type IpcMainInvokeEvent } from 'electron';
import { ATTACH_PATH_CHANNEL, CHANNELS, type AppApi } from '@shared/ipc';
import { PROVIDER_IDS, type ProviderId } from '@shared/provider';
import { MAX_ATTACHMENTS, type AgentCommand, type Attachment, type ModelOption, type UsageLimit } from '@shared/session';
import type { Project, Worktree } from '@shared/workspace';
import type { Attachments } from './attachments';
import { ConversationSearch } from './conversation-search';
import { addServer, listServers, readInstructions, removeServer, writeInstructions } from './extensions';
import type { GlobalShortcut } from './global-shortcut';
import { gitApi } from './git-api';
import { OlderPins } from './older-pins';
import type { AgentProvider } from './providers/types';
import type { RepositoryGuard } from './sessions/guard';
import type { SessionManager } from './sessions/manager';
import { settingsChange, type SettingsFile } from './settings';
import type { Store } from './store';
import { FileIndex } from './workspace/file-index';
import { listDirectory, readProjectFile, writeProjectFile } from './workspace/files';
import { changes, fileDiff, summary } from './workspace/git';
import { searchText } from './workspace/text-search';
import type { Terminals } from './workspace/terminals';
import { assertRemovable, canIsolate, commitAll, countPendingCommits, createWorktree, listIgnored, mergeWorktree, removeWorktree } from './workspace/worktrees';
import * as valid from './validation';

export interface IpcContext {
  window: () => BrowserWindow | null;
  providers: Record<ProviderId, AgentProvider>;
  sessions: SessionManager;
  store: Store;
  limits: Map<ProviderId, Map<string, UsageLimit>>;
  terminals: Terminals;
  guard: RepositoryGuard;
  settings: SettingsFile;
  shortcut: GlobalShortcut;
  attachments: Attachments;
  onUnsavedFiles: (count: number) => void;
  /** Where the copies of projects are kept. */
  worktreeHome: string;
}

const COMMANDS_FRESH_FOR = 5 * 60_000;

const isFolder = (path: string) => stat(path).then((entry) => entry.isDirectory(), () => false);

/**
 * The CLIs' own trust prompt does not appear when they run without a terminal.
 * A project can carry settings and hooks that execute commands, so the question
 * is asked here, in a native dialog the page cannot answer by itself.
 */
async function confirmTrust({ store, window }: IpcContext, cwd: string): Promise<boolean> {
  if (store.isTrusted(cwd)) return true;
  const options = {
    type: 'warning' as const,
    title: 'Confiar nesta pasta?',
    message: 'Você confia nos arquivos desta pasta?',
    detail: `${cwd}\n\nO agente poderá ler esta pasta, e as configurações que existirem nela podem executar comandos. Continue apenas se conhecer a origem do projeto.`,
    buttons: ['Confiar e continuar', 'Cancelar'],
    defaultId: 1,
    cancelId: 1,
    noLink: true,
  };
  const parent = window();
  const { response } = await (parent ? dialog.showMessageBox(parent, options) : dialog.showMessageBox(options));
  if (response !== 0) return false;
  store.trust(cwd);
  return true;
}

export function registerIpc(context: IpcContext): void {
  const { providers, sessions, limits, store, terminals, attachments } = context;
  /** Files, Git and terminals are only for folders the user has already trusted. */
  const trusted = (value: string): string => {
    const cwd = valid.path.parse(value);
    if (!store.isTrusted(cwd)) throw new Error('Esta pasta não foi marcada como confiável.');
    return cwd;
  };
  const folderOrHome = (cwd: string | null) => (cwd === null ? homedir() : trusted(cwd));
  const alone = <T>(cwd: string, run: () => Promise<T>) => context.guard.exclusively(cwd, sessions, run);
  const worktreeOf = (id: string): Worktree => {
    const { worktree } = sessions.get(valid.id.parse(id));
    if (!worktree) throw new Error('Esta conversa trabalha direto na pasta do projeto.');
    return worktree;
  };
  const discard = async (worktree: Worktree) => {
    const result = await removeWorktree(worktree);
    store.removeWorktree(worktree.path);
    return result;
  };
  const olderPins = new OlderPins(() => store.conversations.pinned(), ({ provider, nativeId }) => providers[provider].findHistory(nativeId));
  const readProject = async (path: string): Promise<Project> => {
    const folders = [path, ...store.worktreesOf(path).map(({ cwd }) => cwd)];
    const lists = await Promise.allSettled(
      PROVIDER_IDS.map(async (id) => (await Promise.all(folders.map((folder) => providers[id].listHistory(folder)))).flat()),
    );
    const listed = lists.flatMap((list) => (list.status === 'fulfilled' ? list.value : []));
    const working = PROVIDER_IDS.filter((_, index) => lists[index]!.status === 'fulfilled');
    const entries = store.conversations.decorate([...listed, ...(await olderPins.missing(listed, folders, working))]);
    return {
      path,
      history: entries.sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updatedAt - a.updatedAt),
      failed: PROVIDER_IDS.filter((_, index) => lists[index]!.status === 'rejected'),
    };
  };
  const conversationSearch = new ConversationSearch(store.conversations, {
    history: async () => (await Promise.all(store.listProjects().map(readProject))).flatMap(({ history }) => history),
    read: ({ provider, cwd, nativeId }) => providers[provider].readHistory(cwd, nativeId),
  });
  const fileIndex = new FileIndex();
  /** Asking starts the CLI, which takes seconds. New skills show up after a while. */
  const commands = new Map<string, { at: number; list: Promise<AgentCommand[]> }>();
  const models = new Map<ProviderId, Promise<ModelOption[]>>();

  const api: AppApi = {
    ...gitApi(trusted, alone),
    checkEnvironment: async (provider) => providers[valid.provider.parse(provider)].checkEnvironment(),
    async listModels(value) {
      const provider = valid.provider.parse(value);
      const known = models.get(provider) ?? providers[provider].listModels();
      models.set(provider, known);
      return known.catch((error: unknown) => {
        models.delete(provider);
        throw error;
      });
    },
    async listCommands(value, folder) {
      const provider = valid.provider.parse(value);
      const cwd = trusted(folder);
      const key = `${provider}:${cwd}`;
      const known = commands.get(key);
      if (known && Date.now() - known.at < COMMANDS_FRESH_FOR) return known.list;
      const list = providers[provider].listCommands(cwd);
      commands.set(key, { at: Date.now(), list });
      list.catch(() => commands.delete(key));
      return list;
    },
    listMcpServers: async (provider, cwd) => listServers(valid.provider.parse(provider), folderOrHome(cwd)),
    addMcpServer: async (provider, cwd, server) => addServer(valid.provider.parse(provider), folderOrHome(cwd), valid.newServer.parse(server)),
    removeMcpServer: async (provider, cwd, name, scope) => removeServer(valid.provider.parse(provider), folderOrHome(cwd), valid.id.parse(name), valid.mcpScope.nullable().parse(scope)),
    readInstructions: async (cwd) => readInstructions(cwd === null ? null : trusted(cwd)),
    writeInstructions: async (provider, cwd, original, text) =>
      writeInstructions(valid.provider.parse(provider), cwd === null ? null : trusted(cwd), valid.fileText.nullable().parse(original), valid.fileText.parse(text)),
    async openExternal(url) {
      if (!valid.isWebUrl(url)) throw new Error('Endereço não permitido.');
      await shell.openExternal(url);
    },
    async pickFolder() {
      const parent = context.window();
      const options = { title: 'Escolher a pasta do projeto', properties: ['openDirectory' as const] };
      const { filePaths } = await (parent ? dialog.showOpenDialog(parent, options) : dialog.showOpenDialog(options));
      const [folder] = filePaths;
      return folder && (await confirmTrust(context, folder)) ? folder : null;
    },
    listSessions: async () => sessions.list(),
    async createSession(value) {
      const session = valid.newSession.parse(value);
      const { provider, settings, prompt, origin } = session;
      const attached = attachments.get(session.attachments);
      if (origin) {
        const { cwd, project, worktree, title } = sessions.get(origin.sessionId);
        const prefix = origin.kind === 'review' ? 'Revisão' : 'Continuação';
        return sessions.create({ provider, settings, prompt, attachments: attached, origin, cwd, project, worktree, title: `${prefix}: ${title}` });
      }
      // A conversation started from the Git screen of a copy belongs to that copy.
      const copy = store.worktreeAt(session.cwd);
      if (copy) return sessions.create({ provider, settings, prompt, attachments: attached, origin, cwd: copy.cwd, project: copy.project, worktree: copy });
      const project = session.cwd;
      if (!isAbsolute(project) || !(await isFolder(project))) throw new Error('A pasta escolhida não existe.');
      if (!(await confirmTrust(context, project))) return null;
      const worktree = session.isolate ? await createWorktree(project, prompt || 'imagem', context.worktreeHome) : null;
      if (worktree) {
        store.addWorktree(worktree);
        store.trust(worktree.cwd);
      }
      try {
        const snapshot = await sessions.create({ provider, settings, prompt, attachments: attached, origin, cwd: worktree?.cwd ?? project, project, worktree });
        store.touchProject(project);
        return snapshot;
      } catch (error) {
        // The copy was made for a conversation that never began.
        if (worktree) await discard(worktree).catch(() => {});
        throw error;
      }
    },
    async sendMessage(id, value, ids) {
      const text = valid.messageText.parse(value);
      const attached = attachments.get(valid.attachmentIds.parse(ids));
      if (!text && !attached.length) throw new Error('Escreva uma mensagem.');
      await sessions.send(valid.id.parse(id), text, attached);
    },
    attachImage: async (name, data) => attachments.addImage(valid.id.parse(name), Buffer.from(valid.imageData.parse(data))),
    async pickAttachments() {
      const parent = context.window();
      const options = { title: 'Anexar arquivos', properties: ['openFile' as const, 'multiSelections' as const] };
      const { filePaths } = await (parent ? dialog.showOpenDialog(parent, options) : dialog.showOpenDialog(options));
      if (filePaths.length > MAX_ATTACHMENTS) throw new Error(`Escolha até ${MAX_ATTACHMENTS} arquivos por mensagem.`);
      const added: Attachment[] = [];
      // One at a time, so a batch of large pictures is never all in memory.
      for (const path of filePaths) added.push(await attachments.addFile(path));
      return added;
    },
    previewAttachment: async (id) => attachments.preview(valid.id.parse(id)),
    answerRequest: async (id, requestId, answer) =>
      sessions.answer(valid.id.parse(id), valid.id.parse(requestId), valid.answer.parse(answer)),
    interruptSession: async (id) => sessions.interrupt(valid.id.parse(id)),
    getSettings: async () => context.settings.get(),
    async updateSettings(changes) {
      const valid = settingsChange.parse(changes);
      if (valid.globalShortcut !== undefined && !context.shortcut.set(valid.globalShortcut)) throw new Error('Outro programa já usa esse atalho. Escolha outro.');
      const before = context.settings.get().globalShortcut;
      try {
        return context.settings.update(valid);
      } catch (error) {
        // What was not saved does not stay active.
        if (valid.globalShortcut !== undefined) context.shortcut.set(before);
        throw error;
      }
    },
    globalShortcutWorks: async () => context.shortcut.works(context.settings.get().globalShortcut),
    updateSession: async (id, changes) => sessions.updateSettings(valid.id.parse(id), valid.settings.partial().parse(changes)),
    closeSession: async (id) => sessions.close(valid.id.parse(id)),
    listProjects: () => Promise.all(store.listProjects().map(readProject)),
    updateConversation: async (value, nativeId, change) =>
      store.conversations.update({ provider: valid.provider.parse(value), nativeId: valid.id.parse(nativeId) }, valid.conversationChange.parse(change)),
    async renameSession(id, value) {
      const title = valid.conversationTitle.parse(value);
      const { provider, nativeId } = sessions.get(valid.id.parse(id));
      sessions.rename(id, title);
      // Before its first answer a conversation has no id in the CLI to keep the name under.
      if (nativeId) store.conversations.update({ provider, nativeId }, { title });
    },
    searchConversations: async (query) => conversationSearch.search(valid.note.parse(query)),
    removeProject: async (path) => store.removeProject(valid.path.parse(path)),
    async openHistory(entry) {
      const { provider, nativeId, title, cwd } = valid.historyEntry.parse(entry);
      if (!(await confirmTrust(context, cwd))) return null;
      const worktree = store.worktreeAt(cwd);
      const project = worktree?.project ?? cwd;
      return sessions.openHistory({ provider, nativeId, title, cwd, project, worktree, settings: { model: null, effort: null, permission: 'ask' } });
    },
    usageByProject: async () => store.usageByProject(),
    canIsolate: async (cwd) => canIsolate(valid.path.parse(cwd)),
    async commitChanges(cwd, message) {
      await alone(trusted(cwd), () => commitAll(cwd, valid.message.parse(message)));
    },
    countPendingCommits: async (id) => countPendingCommits(worktreeOf(id)),
    async mergeWorktree(id) {
      const worktree = worktreeOf(id);
      await alone(worktree.project, () => mergeWorktree(worktree));
    },
    listIgnored: async (id) => listIgnored(worktreeOf(id)),
    async removeWorktree(id) {
      const worktree = worktreeOf(id);
      const others = sessions.list().filter((session) => session.id !== id && session.worktree?.path === worktree.path);
      if (others.length) throw new Error(`A conversa "${others[0]!.title}" usa a mesma cópia. Feche-a antes de remover.`);
      await assertRemovable(worktree);
      // Its processes would keep the folder locked. The conversation itself is closed only once
      // the copy is gone, so a failure here leaves the user where they were.
      await sessions.release(id);
      const result = await discard(worktree);
      await sessions.close(id);
      return result;
    },
    getSummary: async (cwd) => summary(trusted(cwd)),
    getChanges: async (cwd) => changes(trusted(cwd)),
    getFileDiff: async (cwd, file) => fileDiff(trusted(cwd), valid.changedFile.parse(file)),
    searchFiles: async (cwd, query, limit, committedOnly) =>
      fileIndex.search(trusted(cwd), valid.note.parse(query), valid.resultLimit.parse(limit), committedOnly === true),
    searchText: async (cwd, search) => searchText(trusted(cwd), valid.textSearch.parse(search)),
    listDirectory: async (cwd, path) => listDirectory(trusted(cwd), valid.path.parse(path)),
    readFile: async (cwd, path) => readProjectFile(trusted(cwd), valid.path.parse(path)),
    writeFile: async (cwd, path, original, content) =>
      writeProjectFile(trusted(cwd), valid.path.parse(path), valid.fileText.parse(original), valid.fileText.parse(content)),
    setUnsavedFiles: async (count) => context.onUnsavedFiles(valid.unsavedCount.parse(count)),
    startTerminal: async (cwd, cols, rows) =>
      terminals.start(trusted(cwd), valid.terminalSize.parse(cols), valid.terminalSize.parse(rows)),
    writeTerminal: async (id, data) => terminals.write(valid.id.parse(id), valid.terminalData.parse(data)),
    resizeTerminal: async (id, cols, rows) =>
      terminals.resize(valid.id.parse(id), valid.terminalSize.parse(cols), valid.terminalSize.parse(rows)),
    stopTerminal: async (id) => terminals.stop(valid.id.parse(id)),
    listLimits: async () => Object.fromEntries([...limits].map(([provider, entries]) => [provider, [...entries.values()]])),
  };

  const isTrusted = (event: IpcMainInvokeEvent) => event.senderFrame === context.window()?.webContents.mainFrame;
  ipcMain.handle(ATTACH_PATH_CHANNEL, (event, path: unknown) => {
    if (!isTrusted(event)) throw new Error('Origem não autorizada.');
    return attachments.addFile(valid.path.parse(path));
  });
  for (const [method, channel] of Object.entries(CHANNELS)) {
    const handler = api[method as keyof AppApi] as (...args: unknown[]) => Promise<unknown>;
    ipcMain.handle(channel, (event, ...args: unknown[]) => {
      if (!isTrusted(event)) throw new Error('Origem não autorizada.');
      return handler(...args);
    });
  }
}
