import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { copyFile, mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { dialog, powerSaveBlocker, shell, type MessageBoxOptions, type OpenDialogOptions } from 'electron';
import { ask } from '@platform/main/ask';
import type { AppHost, RunningApp } from '@platform/main/app/run';
import { launcherOf } from '@platform/main/app/agent-launcher';
import type { Attachment } from '@platform/shared/session';
import { DESIGNER_REVIEW_CHANNELS, type AiChoice, type DesignerReviewApi, type DesignerReviewEvent, type TargetChoice } from '@tool/shared/ipc';
import { decisionKey, statusOf, type Board, type Project, type Reference, type Run, type Screen, type ScreenResult, type Step, type Target as Application } from '@tool/shared/model';
import { coverageOf, type BoardVerdict, type Latest } from '@tool/shared/coverage';
import { nameOfSource, parsePull } from '@platform/shared/pull';
import { decide, type VisualScreen } from '@tool/shared/pull';
import { withRisk } from '@tool/shared/risk';
import { newId, screenFor, sideOf, windowHeight } from '@tool/shared/screens';
import { addStep, describeStep, inSentence } from '@tool/shared/steps';
import { fileOf, startOf } from '@tool/shared/target';
import { promptFor, ReviewChat } from './agent/chat';
import { AgentService } from './agent/service';
import { judge } from './ai/judge';
import { navigate } from './ai/navigate';
import type { Recorded } from './browser/schema';
import { forgetSite, siteSession } from './browser/sessions';
import { copyFolder } from './reference/files';
import { PAGE_SIZE, readReference } from './reference/read';
import { unpack } from './reference/unpack';
import { fixedSize, ReferenceView } from './reference/view';
import { comment } from '@platform/main/pull/repository';
import { pullComment, pullHtml, pullMarkdown } from './pull/report';
import { PullService } from './pull/service';
import { screenParts, toHtml, toMarkdown } from './report';
import { review } from './review';
import { Store } from './store';
import { openSite, targetOf, type Target } from './target';
import { openWindows, WindowTarget, type LiveWindow } from './windows/target';
import * as valid from './validation';

const siteBoard = (url: string): Board => ({ id: url, title: new URL(url).pathname === '/' ? new URL(url).host : decodeURIComponent(new URL(url).pathname), page: null, kind: 'page', scrolls: true, scale: 1, ...PAGE_SIZE });

/** What is being done. One thing at a time: the windows, the AI and the user cannot be shared. */
interface Work {
  controller: AbortController;
  goOn: (() => void) | null;
}

export function startDesignerReview({ register, serveAgent, broadcast, showWindow, root, data, window, providers }: AppHost): RunningApp {
  const store = new Store(join(data, 'reviews'));
  const chosen = new Map<string, string>();
  /** Programs the user picked. The page only gets a name for each. */
  const programs = new Map<string, { program: string; title: string; live?: LiveWindow }>();
  /** The window that each review is about, by the id of the review. It only means something while the window is open. */
  const live = new Map<string, LiveWindow>();
  const tell = (event: DesignerReviewEvent) => broadcast(event);
  let work: Work | null = null;
  let recording: { projectId: string; screenId: string; side: 'reference' | 'target'; end: () => Promise<void>; steps: Step[] } | null = null;
  let ending: Promise<Project | null> | null = null;

  /** By the user, which is not a failure. */
  const isStopped = (error: unknown) => error instanceof Error && error.name === 'AbortError';

  /** Runs something that takes long, telling what it is doing. `outer` can stop this, and nothing else. */
  async function busy<T>(text: string, start: (signal: AbortSignal, say: (text: string) => void) => Promise<T>, outer?: AbortSignal): Promise<T> {
    outer?.throwIfAborted();
    if (work || recording) throw new Error(recording ? 'Termine a gravação antes.' : 'Espere terminar o que está em andamento.');
    const mine: Work = { controller: new AbortController(), goOn: null };
    work = mine;
    // A window nobody sees would keep the program open after the user closed it.
    const main = window();
    const onClosed = () => mine.controller.abort();
    main?.once('closed', onClosed);
    outer?.addEventListener('abort', onClosed, { once: true });
    const say = (next: string) => tell({ type: 'review-work', work: { text: next, waits: false } });
    say(text);
    // With the screen off, some programs stop drawing themselves, and there would be nothing to compare.
    const awake = powerSaveBlocker.start('prevent-display-sleep');
    try {
      return await start(mine.controller.signal, say);
    } catch (error) {
      if (isStopped(error)) throw new Error('Você interrompeu.', { cause: error });
      throw error;
    } finally {
      powerSaveBlocker.stop(awake);
      main?.off('closed', onClosed);
      outer?.removeEventListener('abort', onClosed);
      work = null;
      tell({ type: 'review-work', work: null });
    }
  }
  const waitForUser = (signal: AbortSignal, say: (text: string) => void) => async (text: string) => {
    tell({ type: 'review-work', work: { text, waits: true } });
    await new Promise<void>((resolve, reject) => {
      work!.goOn = resolve;
      signal.addEventListener('abort', () => reject(signal.reason as Error), { once: true });
    });
    say('Continuando');
  };

  /** Asked in a window of the system, which no page can answer by itself. */
  async function confirm(message: string, detail: string, yes: string, signal?: AbortSignal): Promise<boolean> {
    const options: MessageBoxOptions = { type: 'warning', title: 'Designer Review', message, detail, buttons: [yes, 'Cancelar'], defaultId: 1, cancelId: 1, noLink: true, ...(signal && { signal }) };
    const parent = window();
    const { response } = await (parent ? dialog.showMessageBox(parent, options) : dialog.showMessageBox(options));
    return response === 0;
  }

  const findScreen = (project: Project, screenId: unknown) => {
    const id = valid.id.parse(screenId);
    const screen = project.screens.find((candidate) => candidate.id === id);
    if (!screen) throw new Error('Esta tela não existe mais.');
    return screen;
  };

  /** Copies what the user chose into an empty folder and finds out what it is. */
  async function read(source: string, folder: string): Promise<Pick<Reference, 'kind' | 'boards' | 'notes'>> {
    await mkdir(folder, { recursive: true });
    const info = await stat(source).catch(() => {
      throw new Error(`O protótipo não está mais em ${source}.`);
    });
    let left = 0;
    if (info.isDirectory()) await copyFolder(source, folder);
    else if (/\.zip$/i.test(source)) left = await unpack(source, folder);
    else await copyFile(source, join(folder, basename(source)));
    const reading = await readReference(folder);
    if (left) reading.notes.push(`${left === 1 ? '1 arquivo do ZIP não faz' : `${left} arquivos do ZIP não fazem`} parte de uma página, e ${left === 1 ? 'ficou' : 'ficaram'} de fora.`);
    if (reading.kind !== 'html') return reading;
    // Only by showing it can the size of a page be known.
    const view = new ReferenceView({ ...reading, source, online: false, readAt: 0 }, folder);
    try {
      for (const board of reading.boards.slice(0, 40)) {
        const size = await fixedSize(view, board).catch(() => null);
        if (size) Object.assign(board, size, { scrolls: false });
      }
    } finally {
      view.close();
    }
    return reading;
  }

  function applicationOf(choice: TargetChoice, frame = false): Application {
    if (typeof choice === 'string') return { kind: 'site', url: choice };
    const program = programs.get(choice.choice);
    if (!program) throw new Error('Escolha o programa de novo.');
    return { kind: 'window', program: program.program, title: program.title, frame };
  }
  /** Remembers which window was picked for a review, or forgets the one it had. */
  function setLive(projectId: string, choice: TargetChoice): void {
    const picked = typeof choice === 'string' ? undefined : programs.get(choice.choice)?.live;
    if (picked) live.set(projectId, picked);
    else live.delete(projectId);
  }
  const windowOf = (projectId: string) => ({ live: live.get(projectId), onLive: (window: LiveWindow) => void live.set(projectId, window) });

  async function openTarget(project: Project, screen: Screen, signal: AbortSignal, visible = false): Promise<Target> {
    if (project.target.kind === 'window') return new WindowTarget({ program: project.target, size: screen, signal, ...windowOf(project.id) });
    const board = project.reference.boards.find(({ id }) => id === screen.boardId);
    return openSite(siteSession(project.id), screen, {
      signal,
      scale: board?.scale ?? 1,
      ...(visible && {
        visible: {
          title: `${project.name}: aplicação`,
          onClosed: () => work?.controller.abort(new Error('A janela da aplicação foi fechada.')),
        },
      }),
    });
  }

  const pictureOf = async (path: string) => `data:image/png;base64,${(await readFile(path)).toString('base64')}`;

  /** Asks one question, with pictures. The AI reads pages of strangers, so it gets no tools: nothing written there can make it open a file. */
  async function question({ provider, model, effort }: AiChoice, prompt: string, pictures: (Buffer | string)[], signal: AbortSignal): Promise<string> {
    const folder = join(data, 'ai', newId());
    await mkdir(folder, { recursive: true });
    try {
      const attachments = await Promise.all(
        pictures.map(async (picture, index): Promise<Attachment> => {
          const path = join(folder, `imagem-${index + 1}.png`);
          await (typeof picture === 'string' ? copyFile(picture, path) : writeFile(path, picture));
          return { id: String(index), name: basename(path), kind: 'image', path };
        }),
      );
      const { text } = await ask(providers[provider], { cwd: folder, prompt, attachments, settings: { model, effort }, tools: false, signal });
      return text;
    } finally {
      await rm(folder, { recursive: true, force: true }).catch(() => {});
    }
  }

  function onRecorded(recorded: Recorded): void {
    if (!recording) return;
    const { submits: _, ...action } = { submits: false, ...recorded };
    recording.steps = addStep(recording.steps, withRisk(action, newId()));
    tell({ type: 'review-recorded', steps: recording.steps });
  }

  /** What took someone's time is kept here, and not by the page, which may already be showing another review. */
  const keepSteps = (id: string, screenId: string, steps: Step[], side: 'reference' | 'target' = 'target') =>
    store.change(id, (project) => {
      findScreen(project, screenId);
      return { ...project, screens: project.screens.map((screen) => (screen.id === screenId ? { ...screen, [side === 'target' ? 'steps' : 'referenceSteps']: steps } : screen)) };
    });

  /** When the steps cannot be saved the recording is still there, to try again. */
  const endRecording = (keep: boolean): Promise<Project | null> =>
    (ending ??= (async () => {
      if (!recording) return null;
      await recording.end().catch(() => {});
      const { projectId, screenId, side, steps } = recording;
      const project = keep && steps.length ? await keepSteps(projectId, screenId, steps, side) : null;
      recording = null;
      return project;
    })().finally(() => (ending = null)));

  /** What is done in the prototype before looking at it, such as going to a screen that has no address of its own. */
  async function recordPrototype(project: Project, screen: Screen, signal: AbortSignal, visible: { title: string; onClosed: () => void }): Promise<void> {
    const board = project.reference.boards.find(({ id }) => id === screen.boardId);
    if (!board || board.kind === 'image') throw new Error('Uma imagem não tem o que gravar.');
    const view = new ReferenceView(project.reference, store.referenceOf(project.id), signal, project.id);
    let page: Awaited<ReturnType<typeof view.open>>;
    try {
      page = await view.open(board, screen, { visible, onRecorded });
    } catch (error) {
      view.close();
      throw error;
    }
    const end = async () => {
      page.close();
      view.close();
    };
    recording = { projectId: project.id, screenId: screen.id, side: 'reference', end, steps: [] };
    window()?.once('closed', () => void endRecording(true).catch(() => {}));
  }

  /** Measures some of the screens. null when the user, or `outer`, stopped it. */
  async function compare(id: string, screenIds: string[], options: { links: boolean }, outer?: AbortSignal): Promise<Run | null> {
    const project = await store.read(id);
    const screens = [...new Set(screenIds)].map((screenId) => findScreen(project, screenId));
    if (!screens.length) throw new Error('Escolha pelo menos uma tela.');
    return busy('Abrindo as telas', async (signal, say) => {
      const risky = screens.flatMap(({ title, steps, referenceSteps }) => [...steps, ...(project.reference.kind === 'site' ? referenceSteps : [])].filter((step) => step.risky).map((step) => `${title}: ${describeStep(step)}`));
      if (risky.length && !(await confirm('Estes passos podem comprar, apagar ou sair da conta. Repetir?', risky.slice(0, 15).join('\n'), 'Repetir os passos', signal))) return null;
      const last = new Map<string, ScreenResult>();
      for (const { id: runId } of await store.runs(id)) {
        const { screens: before } = await store.readRun(id, runId).catch(() => ({ screens: [] }));
        for (const result of before) if (!result.error && !last.has(result.screenId)) last.set(result.screenId, result);
        if (screens.every((screen) => last.has(screen.id))) break;
      }
      const { id: runId, at, folder } = await store.startRun(id);
      const view = new ReferenceView(project.reference, store.referenceOf(id), signal, id);
      try {
        const results = await review(project, screens, folder, (screenId) => last.get(screenId) ?? null, { links: options?.links === true }, {
          view,
          openTarget: (screen, visible) => openTarget(project, screen, signal, visible),
          waitForUser: waitForUser(signal, say),
          onWork: say,
          signal,
        });
        const run = { id: runId, at, screens: results };
        await store.saveRun(id, run);
        await store.removeOldRuns(id);
        return run;
      } catch (error) {
        await store.removeRun(id, runId);
        if (isStopped(error)) return null;
        throw error;
      } finally {
        view.close();
      }
    }, outer);
  }

  /** What a report is about: one run, or the last time that each screen was compared. */
  async function toReport(project: Project, runId: string | null): Promise<{ run: Run; folders: Map<string, string>; coverage?: BoardVerdict[] }> {
    const folders = new Map<string, string>();
    if (runId !== null) {
      const run = await store.readRun(project.id, runId);
      for (const { screenId } of run.screens) folders.set(screenId, store.runFolder(project.id, runId));
      return { run, folders };
    }
    const latest: Record<string, Latest> = {};
    for (const { id } of await store.runs(project.id)) {
      const run = await store.readRun(project.id, id).catch(() => null);
      for (const result of run?.screens ?? []) {
        if (latest[result.screenId]) continue;
        latest[result.screenId] = { at: run!.at, result };
        folders.set(result.screenId, store.runFolder(project.id, id));
      }
    }
    // What is from before the review only counts for the coverage, which says so.
    const since = project.audit?.startedAt ?? 0;
    const screens = project.screens.flatMap(({ id }) => (latest[id] && latest[id].at >= since ? [latest[id].result] : []));
    return { run: { id: 'all', at: project.audit?.endedAt ?? Date.now(), screens }, folders, coverage: coverageOf(project, latest) };
  }

  /** Asks the AI about what was measured in one screen, and keeps what it says. */
  async function judgeScreen(id: string, runId: string, screenId: string, choice: AiChoice, outer?: AbortSignal): Promise<Run> {
    const run = await store.readRun(id, runId);
    const result = run.screens.find((candidate) => candidate.screenId === screenId);
    if (!result?.images) throw new Error('Esta tela não foi comparada.');
    const { reference, target } = result.images;
    return busy(`A IA está olhando “${result.title}”`, async (signal) => {
      const judged = await judge(result, (prompt) => question(choice, prompt, [reference, target].map((file) => join(store.runFolder(id, runId), valid.pictureName.parse(file))), signal));
      const next = { ...run, screens: run.screens.map((candidate) => (candidate === result ? judged : candidate)) };
      await store.saveRun(id, next);
      return next;
    }, outer);
  }

  let service: AgentService;
  const pulls = new PullService({
    folder: data,
    newFolder: () => join(data, 'ai', newId()),
    launcher: launcherOf(root),
    providers,
    invite: (id, code) => service.inviteReader(id, code),
    dismiss: (ticket) => service.dismiss(ticket),
    async look(projectId, choice, signal, say) {
      const project = await store.read(projectId);
      say('Comparando as telas');
      const run = await compare(projectId, project.screens.map(({ id }) => id), { links: false }, signal);
      signal.throwIfAborted();
      if (!run) throw new Error('A comparação foi interrompida.');
      tell({ type: 'review-changed', id: projectId });
      const gaps: string[] = [];
      for (const result of run.screens) {
        if (!result.images || !result.findings.length) continue;
        say(`A IA está olhando “${result.title}”`);
        try {
          await judgeScreen(projectId, run.id, result.screenId, choice, signal);
        } catch (error) {
          signal.throwIfAborted();
          // What was measured stays, and all of it counts as different.
          gaps.push(`A IA não olhou a tela “${result.title}”: ${error instanceof Error ? error.message : String(error)}`);
        }
      }
      tell({ type: 'review-changed', id: projectId });
      return { runId: run.id, gaps };
    },
    async see(projectId, runId) {
      // Only what was measured that time, whatever the review of the prototype has been through.
      const { audit: _, ...project } = await store.read(projectId);
      const run = await store.readRun(projectId, runId);
      const latest = Object.fromEntries(run.screens.map((result) => [result.screenId, { at: run.at, result }]));
      const screens = coverageOf(project, latest).map(({ board, verdict, why, screens: compared }): VisualScreen => {
        const found = compared.flatMap((id) => (latest[id]?.result.findings ?? []).filter((finding) => statusOf(id, finding, project.decisions) !== 'ignored'));
        return { title: board.title, verdict, why, defects: found.filter(({ opinion }) => !opinion || opinion.verdict === 'defect').length };
      });
      return { runId, name: project.name, screens };
    },
    changed: (pull) => tell({ type: 'review-pull', pull }),
  });
  /** Where the user wants to save a report. null when they give up. */
  async function placeFor(title: string, format: 'html' | 'markdown'): Promise<string | null> {
    const extension = format === 'markdown' ? 'md' : 'html';
    const parent = window();
    const options = { title: 'Salvar o relatório', defaultPath: `${title.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '-')}.${extension}`, filters: [{ name: format === 'markdown' ? 'Markdown' : 'Página', extensions: [extension] }] };
    const { filePath } = await (parent ? dialog.showSaveDialog(parent, options) : dialog.showSaveDialog(options));
    return filePath || null;
  }
  let chat: { talk: ReviewChat; ticket: string } | null = null;
  const closeChat = async () => {
    const closing = chat;
    chat = null;
    if (!closing) return;
    service.dismiss(closing.ticket);
    tell({ type: 'review-chat', chat: null });
    await closing.talk.close();
  };

  const api: DesignerReviewApi = {
    listProjects: async () => (await store.list()).map(({ id, name, screens, updatedAt }) => ({ id, name, screens: screens.length, updatedAt })),
    async openProject(id) {
      return { project: await store.read(id), runs: await store.runs(id) };
    },

    async chooseReference(kind) {
      const options: OpenDialogOptions =
        kind === 'folder'
          ? { title: 'Escolher a pasta do protótipo', properties: ['openDirectory'] }
          : { title: 'Escolher o protótipo', properties: ['openFile'], filters: [{ name: 'Protótipos', extensions: ['zip', 'html', 'htm', 'png', 'jpg', 'jpeg', 'webp'] }] };
      const parent = window();
      const { filePaths } = await (parent ? dialog.showOpenDialog(parent, options) : dialog.showOpenDialog(options));
      const [path] = filePaths;
      if (!path) return null;
      const id = newId();
      chosen.set(id, path);
      return { id, name: basename(path) };
    },

    async listWindows() {
      return (await openWindows()).map(({ title, program, width, height, window: handle, process }) => {
        const id = newId();
        programs.set(id, { program, title, live: { window: handle, process } });
        return { id, name: title, program: fileOf(program), width, height };
      });
    },
    async chooseProgram() {
      const options: OpenDialogOptions = { title: 'Escolher o programa', properties: ['openFile'], filters: [{ name: 'Programas', extensions: ['exe'] }] };
      const parent = window();
      const { filePaths } = await (parent ? dialog.showOpenDialog(parent, options) : dialog.showOpenDialog(options));
      const [program] = filePaths;
      if (!program) return null;
      const id = newId();
      programs.set(id, { program, title: '' });
      return { id, name: fileOf(program) };
    },

    async createProject(value) {
      const { name, reference, target: choice } = valid.newProject.parse(value);
      const target = applicationOf(choice);
      const source = 'url' in reference ? reference.url : chosen.get(reference.choice);
      if (!source) throw new Error('Escolha o protótipo de novo.');
      const id = randomUUID();
      return busy('Lendo o protótipo', async () => {
        try {
          const reading = 'url' in reference ? { kind: 'site' as const, boards: [siteBoard(source)], notes: [] } : await read(source, store.referenceOf(id));
          const now = Date.now();
          const project: Project = {
            id,
            name,
            reference: { ...reading, source, online: false, readAt: now },
            target,
            screens: reading.boards.map((board) => screenFor(board, startOf(target))),
            decisions: {},
            createdAt: now,
            updatedAt: now,
          };
          await store.create(project);
          setLive(id, choice);
          return project;
        } catch (error) {
          await rm(store.folderOf(id), { recursive: true, force: true }).catch(() => {});
          throw error;
        }
      });
    },

    async refreshReference(id) {
      const { reference } = await store.read(id);
      if (reference.kind === 'site') throw new Error('Um site é lido de novo a cada comparação.');
      return busy('Lendo o protótipo de novo', async () => {
        const draft = join(store.folderOf(id), `reference-${newId()}`);
        try {
          const reading = await read(reference.source, draft);
          const project = await store.replaceReference(id, draft, (project) => {
            const known = new Set(project.screens.map(({ boardId }) => boardId));
            const scales = new Map(project.reference.boards.map(({ id: board, scale }) => [board, scale]));
            const boards = reading.boards.map((board) => {
              const scale = scales.get(board.id) ?? board.scale;
              return { ...board, scale, width: Math.round((board.width * board.scale) / scale), height: Math.round((board.height * board.scale) / scale) };
            });
            const sizes = new Map(boards.map((board) => [board.id, board]));
            const before = new Map(project.reference.boards.map((board) => [board.id, board]));
            // Follows the size of the board, unless the user chose another one.
            const screens = project.screens.map((screen) => {
              const [old, now] = [before.get(screen.boardId), sizes.get(screen.boardId)];
              return old && now && screen.width === sideOf(old.width) && screen.height === windowHeight(old) ? { ...screen, width: sideOf(now.width), height: windowHeight(now) } : screen;
            });
            return {
              ...project,
              reference: { ...project.reference, ...reading, boards, readAt: Date.now() },
              screens: [...screens, ...boards.filter((board) => !known.has(board.id)).map((board) => screenFor(board, startOf(project.target)))],
            };
          });
          await rm(join(store.folderOf(id), 'previews'), { recursive: true, force: true });
          return project;
        } finally {
          await rm(draft, { recursive: true, force: true }).catch(() => {});
        }
      });
    },

    async updateProject(id, value) {
      const { name, target: choice, frame, online, screens } = valid.changes.parse(value);
      if (online !== undefined) await rm(join(store.folderOf(id), 'previews'), { recursive: true, force: true });
      const changed = await store.change(id, (project) => {
        const before = project.target;
        const target = { ...(choice === undefined ? before : applicationOf(choice, before.kind === 'window' && before.frame)) };
        if (target.kind === 'window') target.frame = frame ?? target.frame;
        // Screens that started at the old address go along with it. From a site to a program, or back, all of them do.
        const follows = (screen: Screen) => before.kind !== target.kind || (before.kind === 'site' && screen.url === before.url);
        return {
          ...project,
          name: name ?? project.name,
          screens: screens ?? (choice === undefined ? project.screens : project.screens.map((screen) => (follows(screen) ? { ...screen, url: startOf(target) } : screen))),
          target,
          reference: { ...project.reference, online: online ?? project.reference.online },
        };
      });
      if (choice !== undefined) setLive(id, choice);
      return changed;
    },

    async addAddress(id, value) {
      const url = valid.address.parse(value);
      return store.change(id, (project) => {
        if (project.reference.kind !== 'site') throw new Error('Só quando o protótipo é um site.');
        if (project.reference.boards.some((board) => board.id === url)) throw new Error('Este endereço já está na lista.');
        const board = siteBoard(url);
        return { ...project, reference: { ...project.reference, boards: [...project.reference.boards, board] }, screens: [...project.screens, screenFor(board, startOf(project.target))] };
      });
    },

    async setScale(id, boardId, value) {
      const scale = Number(value);
      if (![1, 1.5, 2, 3, 4].includes(scale)) throw new Error('Escala inválida.');
      const project = await store.change(id, (project) => {
        const board = project.reference.boards.find((candidate) => candidate.id === boardId && candidate.kind === 'image');
        if (!board) throw new Error('Esta imagem não existe mais.');
        const next = { ...board, scale, width: Math.round((board.width * board.scale) / scale), height: Math.round((board.height * board.scale) / scale) };
        return {
          ...project,
          reference: { ...project.reference, boards: project.reference.boards.map((candidate) => (candidate === board ? next : candidate)) },
          screens: project.screens.map((screen) => (screen.boardId === boardId && screen.width === sideOf(board.width) ? { ...screen, width: sideOf(next.width), height: sideOf(next.height) } : screen)),
        };
      });
      await rm(join(store.folderOf(id), 'previews'), { recursive: true, force: true });
      return project;
    },

    async deleteProject(id) {
      await store.read(id);
      if (work || recording) throw new Error('Espere terminar o que está em andamento.');
      if (chat?.talk.projectId === id) await closeChat();
      await Promise.all([forgetSite(id, 'target'), forgetSite(id, 'reference')]);
      await shell.trashItem(store.folderOf(id));
    },

    async boardPicture(id, boardId) {
      const { reference } = await store.read(id);
      const at = reference.boards.findIndex((board) => board.id === boardId);
      const board = reference.boards[at];
      if (!board) throw new Error('Esta tela não existe mais no protótipo.');
      const path = join(store.folderOf(id), 'previews', `${at}.png`);
      const known = await pictureOf(path).catch(() => null);
      if (known) return known;
      const view = new ReferenceView(reference, store.referenceOf(id), undefined, id);
      try {
        const page = await view.open(board, { width: board.width, height: windowHeight(board) });
        try {
          const { png } = await page.capture();
          await mkdir(join(store.folderOf(id), 'previews'), { recursive: true });
          await writeFile(path, png);
        } finally {
          page.close();
        }
      } finally {
        view.close();
      }
      return pictureOf(path);
    },

    async decide(id, screenId, rawKey, value) {
      const key = decisionKey(valid.id.parse(screenId), valid.key.parse(rawKey));
      const change = valid.decisionChange.parse(value);
      return store.change(id, (project) => {
        const { [key]: before, ...others } = project.decisions;
        const next = { ...{ status: 'open' as const, comment: '' }, ...before, ...change };
        return { ...project, decisions: next.status === 'open' && !next.comment.trim() ? others : { ...others, [key]: next } };
      });
    },

    async startRecording(id, screenId, rawSide) {
      const side = rawSide === 'reference' ? 'reference' : 'target';
      const project = await store.read(id);
      const screen = findScreen(project, screenId);
      await busy(side === 'target' ? 'Abrindo a aplicação' : 'Abrindo o protótipo', async (signal) => {
        const visible = {
          title: `${project.name}: gravando os passos`,
          onClosed: () => void endRecording(true).then((kept) => tell({ type: 'review-recording-closed', project: kept }), () => {}),
        };
        if (side === 'reference') return recordPrototype(project, screen, signal, visible);
        const program = project.target.kind === 'window' ? new WindowTarget({ program: project.target, size: null, onRecorded, ...windowOf(project.id) }) : null;
        const target =
          program ??
          (await openSite(siteSession(project.id), screen, {
            signal,
            onRecorded,
            visible,
          }));
        const end = async () => {
          await program?.unwatch().catch(() => {});
          target.close();
        };
        try {
          await target.open(screen.url);
          // Before it begins, or the first thing done would have nowhere to go.
          recording = { projectId: project.id, screenId: screen.id, side, end, steps: [] };
          await program?.watch();
        } catch (error) {
          recording = null;
          target.close();
          throw error;
        }
        window()?.once('closed', () => void endRecording(true).catch(() => {}));
      });
    },
    stopRecording: (keep) => endRecording(keep === true),

    async navigate(id, screenId, rawGoal, rawAi) {
      const project = await store.read(id);
      const screen = findScreen(project, screenId);
      const goal = valid.goal.parse(rawGoal);
      const choice = valid.ai.parse(rawAi);
      return busy('A IA está procurando o caminho', async (signal, say) => {
        const target = await openTarget(project, screen, signal);
        try {
          await target.open(screen.url);
          const steps = await navigate({
            target,
            goal,
            newId,
            ask: (prompt, picture) => question(choice, prompt, [picture], signal),
            consent: (step, why) => confirm(`A IA quer: ${inSentence(step)}`, `${why}\n\nPermita só se isso não causar nada que você não queira.`, 'Permitir'),
            onStep: (step) => say(`A IA fez: ${inSentence(step)}`),
          });
          return steps.length ? await keepSteps(id, screen.id, steps) : project;
        } finally {
          target.close();
        }
      });
    },

    async signIn(id) {
      const { name, reference } = await store.read(id);
      const [board] = reference.boards;
      if (reference.kind !== 'site' || !board) throw new Error('Só um protótipo que é um site pede para entrar.');
      await busy('Abrindo o protótipo', async (signal, say) => {
        const view = new ReferenceView(reference, store.referenceOf(id), signal, id);
        const page = await view.open(board, { width: 1280, height: 800 }, { visible: { title: `${name}: protótipo`, onClosed: () => work?.goOn?.() } });
        try {
          await waitForUser(signal, say)('Entre na sua conta na janela do protótipo e continue. A ferramenta não vê o que você digita.');
        } finally {
          page.close();
          view.close();
        }
      });
      await rm(join(store.folderOf(id), 'previews'), { recursive: true, force: true });
    },

    async forgetSite(id, side) {
      await store.read(id);
      if (work || recording) throw new Error('Espere terminar o que está em andamento.');
      await forgetSite(id, side === 'reference' ? 'reference' : 'target');
    },

    run: (id, screenIds, options) => compare(id, screenIds, options),

    getRun: (id, runId) => store.readRun(id, runId),
    runPicture: async (id, runId, file) => pictureOf(join(store.runFolder(id, runId), valid.pictureName.parse(file))),

    async judge(id, runId, screenId, rawAi) {
      return judgeScreen(id, runId, screenId, valid.ai.parse(rawAi));
    },

    async startAgent(id, rawAi, rawNote) {
      const [choice, note] = [valid.ai.parse(rawAi), valid.note.parse(rawNote)];
      const project = await store.read(id);
      if (!project.reference.boards.length) throw new Error('O protótipo não tem telas.');
      const launcher = launcherOf(root);
      if (!existsSync(launcher)) throw new Error('A ligação dos agentes ainda não existe neste computador. Abra a Dev Workstation 0.4.0 ou mais nova, e abra a Designer Review por ela.');
      await closeChat();
      const talk = new ReviewChat(id, choice, join(data, 'ai', newId()), (state) => chat?.talk === talk && tell({ type: 'review-chat', chat: state }));
      const mine = (chat = { talk, ticket: service.invite(id) });
      tell({ type: 'review-chat', chat: talk.state });
      try {
        await talk.start(providers[choice.provider], launcher, mine.ticket, promptFor(id, note));
      } catch (error) {
        if (chat === mine) await closeChat();
        throw error;
      }
    },
    agentChat: async () => chat?.talk.state ?? null,
    async tellAgent(text) {
      if (!chat) throw new Error('A conversa terminou.');
      await chat.talk.send(valid.goal.parse(text));
    },
    async stopAgent() {
      work?.controller.abort();
      // Before it begins there is nothing to go on with later.
      if (chat && !chat.talk.hasBegun) await closeChat();
      else await chat?.talk.stop();
    },
    closeAgent: closeChat,

    goOn: async () => work?.goOn?.(),
    stop: async () => work?.controller.abort(),

    async saveReport(id, runId, format) {
      const project = await store.read(id);
      const { run, folders, coverage } = await toReport(project, runId);
      const filePath = await placeFor(`Revisão ${project.name} ${new Date(run.at).toISOString().slice(0, 10)}`, format);
      if (!filePath) return null;
      await writeFile(filePath, format === 'markdown' ? toMarkdown(project, run, coverage) : await toHtml(project, run, (screenId, file) => pictureOf(join(folders.get(screenId)!, valid.pictureName.parse(file))), coverage));
      return filePath;
    },

    listPulls: async () => (await pulls.list()).map((pull) => ({ id: pull.id, source: pull.source, title: pull.info?.title ?? '', running: pulls.isRunning(pull.id), verdict: decide(pull)?.verdict ?? null, updatedAt: pull.updatedAt })),
    async chooseRepository() {
      const parent = window();
      const options: OpenDialogOptions = { title: 'Escolher a pasta do repositório', properties: ['openDirectory'] };
      const { filePaths: [path] } = await (parent ? dialog.showOpenDialog(parent, options) : dialog.showOpenDialog(options));
      return path ? { id: choose(chosen, path), name: basename(path) } : null;
    },
    async createPull(value) {
      const { source, projectId } = valid.newPull.parse(value);
      if (projectId) await store.read(projectId);
      if ('address' in source) return pulls.create({ kind: 'github', ...parsePull(source.address)! }, projectId);
      const path = chosen.get(source.choice);
      if (!path) throw new Error('Escolha a pasta de novo.');
      return pulls.create({ kind: 'local', path, base: source.base, head: source.head }, projectId);
    },
    openPull: (id) => pulls.open(id),
    async linkPull(id, projectId) {
      if (projectId !== null) await store.read(projectId);
      return pulls.link(id, projectId);
    },
    startPull: (id, ai, verifier) => pulls.start(id, valid.ai.parse(ai), valid.ai.parse(verifier)),
    stopPull: () => pulls.stop(),
    async deletePull(id) {
      if (pulls.isRunning(id)) throw new Error('Interrompa a revisão antes.');
      await pulls.store.read(id);
      await shell.trashItem(pulls.store.folderOf(id));
    },
    async savePullReport(id, format) {
      const pull = await pulls.open(id);
      const markdown = pullMarkdown(pull);
      const filePath = await placeFor(`Revisão da PR ${nameOfSource(pull.source)}`, format);
      if (!filePath) return null;
      if (format === 'markdown') await writeFile(filePath, markdown);
      else {
        let screens: string[] = [];
        if (pull.visual && pull.projectId) {
          const [project, run] = await Promise.all([store.read(pull.projectId), store.readRun(pull.projectId, pull.visual.runId)]).catch(() => [null, null] as const);
          if (project) screens = await screenParts(project, run, (_screenId, file) => pictureOf(join(store.runFolder(project.id, run.id), valid.pictureName.parse(file))));
        }
        await writeFile(filePath, pullHtml(pull, screens));
      }
      return filePath;
    },
    async commentPull(id) {
      const pull = await pulls.open(id);
      if (pull.source.kind !== 'github') throw new Error('Só uma PR do GitHub recebe comentários.');
      const markdown = pullComment(pull);
      // The limit of GitHub.
      if (markdown.length > 65_000) throw new Error('O relatório é grande demais para um comentário. Salve-o em Markdown.');
      if (!(await confirm(`Comentar em ${nameOfSource(pull.source)}?`, 'O relatório inteiro, sem as imagens, vai para a PR com a sua conta do GitHub. Quem vê a PR vai poder ler.', 'Comentar'))) return false;
      const folder = join(data, 'ai', newId());
      await mkdir(folder, { recursive: true });
      try {
        await writeFile(join(folder, 'relatorio.md'), markdown);
        await comment(pull.source, join(folder, 'relatorio.md'));
      } finally {
        await rm(folder, { recursive: true, force: true }).catch(() => {});
      }
      return true;
    },
  };
  register<DesignerReviewApi>(DESIGNER_REVIEW_CHANNELS, api);

  /** One side of a screen, for an agent to drive. */
  async function openSide(project: Project, screen: Screen, side: 'reference' | 'target', signal: AbortSignal, visible: boolean): Promise<{ target: Target; close: () => void }> {
    if (side === 'target') {
      const target = await openTarget(project, screen, signal, visible);
      return { target, close: target.close };
    }
    const board = project.reference.boards.find(({ id }) => id === screen.boardId);
    if (!board) throw new Error('Esta tela não existe mais no protótipo.');
    const view = new ReferenceView(project.reference, store.referenceOf(project.id), signal, project.id);
    try {
      const page = await view.open(board, screen, visible ? { visible: { title: `${project.name}: protótipo`, onClosed: () => work?.controller.abort(new Error('A janela do protótipo foi fechada.')) } } : {});
      return {
        target: targetOf(page),
        close: () => {
          page.close();
          view.close();
        },
      };
    } catch (error) {
      view.close();
      throw error;
    }
  }

  const choose = <T>(among: Map<string, T>, value: T) => {
    const id = newId();
    among.set(id, value);
    return id;
  };
  service = new AgentService({
    api,
    compare,
    busy,
    waitForUser,
    confirm(...asked) {
      // The user may be looking at the terminal where the agent is.
      showWindow();
      return confirm(...asked);
    },
    windows: openWindows,
    chooseWindow: ({ program, title, window: handle, process }) => choose(programs, { program, title, ...(handle !== undefined && process !== undefined && { live: { window: handle, process } }) }),
    choosePrototype: (path) => choose(chosen, path),
    openSide,
    keepSteps,
    async addScreen(id, boardId, title) {
      const project = await store.read(id);
      const board = project.reference.boards.find((candidate) => candidate.id === boardId);
      if (!board) throw new Error('Essa tela não existe no protótipo. Veja os ids em `review`.');
      const screen = { ...screenFor(board, startOf(project.target)), title };
      await store.change(id, (now) => ({ ...now, screens: [...now.screens, screen] }));
      return screen;
    },
    change: (id, change) => store.change(id, change),
    saveRun: (id, run) => store.saveRun(id, run),
    changed: (id) => tell({ type: 'review-changed', id }),
  });
  serveAgent(service);

  return {
    dispose: async () => {
      await Promise.all([closeChat().catch(() => {}), pulls.stop().catch(() => {})]);
      work?.controller.abort();
      await endRecording(true).catch(() => {});
    },
  };
}
