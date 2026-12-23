import { stat } from 'node:fs/promises';
import { isAbsolute } from 'node:path';
import { dialog, ipcMain, shell, type BrowserWindow, type IpcMainInvokeEvent } from 'electron';
import { CHANNELS, type DuetoApi } from '@shared/ipc';
import { PROVIDER_IDS, type ProviderId } from '@shared/provider';
import type { ModelOption, UsageLimit } from '@shared/session';
import type { Project } from '@shared/workspace';
import type { AgentProvider } from './providers/types';
import type { SessionManager } from './sessions/manager';
import type { Store } from './store';
import { listDirectory, readProjectFile } from './workspace/files';
import { changes, fileDiff } from './workspace/git';
import type { Terminals } from './workspace/terminals';
import * as valid from './validation';

export interface IpcContext {
  window: () => BrowserWindow | null;
  providers: Record<ProviderId, AgentProvider>;
  sessions: SessionManager;
  store: Store;
  limits: Map<ProviderId, Map<string, UsageLimit>>;
  terminals: Terminals;
}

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
  const { providers, sessions, limits, store, terminals } = context;
  /** Files, Git and terminals are only for folders the user has already trusted. */
  const trusted = (value: string): string => {
    const cwd = valid.path.parse(value);
    if (!store.isTrusted(cwd)) throw new Error('Esta pasta não foi marcada como confiável.');
    return cwd;
  };
  const models = new Map<ProviderId, Promise<ModelOption[]>>();

  const api: DuetoApi = {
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
    async openExternal(url) {
      if (!valid.isWebUrl(url)) throw new Error('Endereço não permitido.');
      await shell.openExternal(url);
    },
    async pickFolder() {
      const parent = context.window();
      const options = { title: 'Escolher a pasta do projeto', properties: ['openDirectory' as const] };
      const { filePaths } = await (parent ? dialog.showOpenDialog(parent, options) : dialog.showOpenDialog(options));
      return filePaths[0] ?? null;
    },
    listSessions: async () => sessions.list(),
    async createSession(value) {
      const session = valid.newSession.parse(value);
      const isFolder = isAbsolute(session.cwd) && (await stat(session.cwd).then((entry) => entry.isDirectory(), () => false));
      if (!isFolder) throw new Error('A pasta escolhida não existe.');
      if (!(await confirmTrust(context, session.cwd))) return null;
      const snapshot = await sessions.create(session);
      store.touchProject(session.cwd);
      return snapshot;
    },
    sendMessage: async (id, text) => sessions.send(valid.id.parse(id), valid.message.parse(text)),
    answerRequest: async (id, requestId, answer) =>
      sessions.answer(valid.id.parse(id), valid.id.parse(requestId), valid.answer.parse(answer)),
    interruptSession: async (id) => sessions.interrupt(valid.id.parse(id)),
    updateSettings: async (id, changes) => sessions.updateSettings(valid.id.parse(id), valid.settings.partial().parse(changes)),
    closeSession: async (id) => sessions.close(valid.id.parse(id)),
    listProjects: () =>
      Promise.all(
        store.listProjects().map(async (path): Promise<Project> => {
          const lists = await Promise.allSettled(PROVIDER_IDS.map((id) => providers[id].listHistory(path)));
          return {
            path,
            history: lists.flatMap((list) => (list.status === 'fulfilled' ? list.value : [])).sort((a, b) => b.updatedAt - a.updatedAt),
            failed: PROVIDER_IDS.filter((_, index) => lists[index]!.status === 'rejected'),
          };
        }),
      ),
    removeProject: async (path) => store.removeProject(valid.path.parse(path)),
    async openHistory(value, entry) {
      const cwd = valid.path.parse(value);
      const { provider, nativeId, title } = valid.historyEntry.parse(entry);
      if (!(await confirmTrust(context, cwd))) return null;
      return sessions.openHistory({ provider, nativeId, title, cwd, settings: { model: null, effort: null, permission: 'ask' } });
    },
    usageByProject: async () => store.usageByProject(),
    getChanges: async (cwd) => changes(trusted(cwd)),
    getFileDiff: async (cwd, file) => fileDiff(trusted(cwd), valid.changedFile.parse(file)),
    listDirectory: async (cwd, path) => listDirectory(trusted(cwd), valid.path.parse(path)),
    readFile: async (cwd, path) => readProjectFile(trusted(cwd), valid.path.parse(path)),
    startTerminal: async (cwd, cols, rows) =>
      terminals.start(trusted(cwd), valid.terminalSize.parse(cols), valid.terminalSize.parse(rows)),
    writeTerminal: async (id, data) => terminals.write(valid.id.parse(id), valid.terminalData.parse(data)),
    resizeTerminal: async (id, cols, rows) =>
      terminals.resize(valid.id.parse(id), valid.terminalSize.parse(cols), valid.terminalSize.parse(rows)),
    stopTerminal: async (id) => terminals.stop(valid.id.parse(id)),
    listLimits: async () => Object.fromEntries([...limits].map(([provider, entries]) => [provider, [...entries.values()]])),
  };

  const isTrusted = (event: IpcMainInvokeEvent) => event.senderFrame === context.window()?.webContents.mainFrame;
  for (const [method, channel] of Object.entries(CHANNELS)) {
    const handler = api[method as keyof DuetoApi] as (...args: unknown[]) => Promise<unknown>;
    ipcMain.handle(channel, (event, ...args: unknown[]) => {
      if (!isTrusted(event)) throw new Error('Origem não autorizada.');
      return handler(...args);
    });
  }
}
