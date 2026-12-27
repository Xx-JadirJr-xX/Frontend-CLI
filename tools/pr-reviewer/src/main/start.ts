import { randomUUID } from 'node:crypto';
import { existsSync, rmSync } from 'node:fs';
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { dialog, powerSaveBlocker, shell, type MessageBoxOptions, type OpenDialogOptions } from 'electron';
import { ask } from '@platform/main/ask';
import { launcherOf, runLauncher } from '@platform/main/app/agent-launcher';
import type { AppHost, RunningApp } from '@platform/main/app/run';
import { comment, openPulls } from '@platform/main/pull/repository';
import { AGENT_SERVER } from '@platform/shared/agent';
import { nameOfSource, parsePull, type PullSource } from '@platform/shared/pull';
import { PR_REVIEWER_CHANNELS, type NewSource, type PrReviewerApi, type PrReviewerEvent, type ReportFormat } from '@tool/shared/ipc';
import { decide, type Review } from '@tool/shared/review';
import { AgentService } from './agent/service';
import { toComment, toHtml, toMarkdown } from './report';
import { readText, tail } from './run/files';
import { ReviewService } from './service';
import { ReviewStore } from './store';
import * as valid from './validation';

const FORMATS: Record<ReportFormat, { name: string; extension: string }> = { html: { name: 'Página', extension: 'html' }, markdown: { name: 'Markdown', extension: 'md' }, json: { name: 'JSON', extension: 'json' } };
const MAX_LOG = 200_000;

export function startPrReviewer({ register, serveAgent, broadcast, root, data, window, providers }: AppHost): RunningApp {
  const store = new ReviewStore(data);
  const agents = new AgentService();
  const launcher = launcherOf(root);
  const work = join(data, 'work');
  // What was left when the program ended in the middle of a review. Only one of this tool is ever open.
  rmSync(work, { recursive: true, force: true, maxRetries: 2 });
  /** The folders that the user picked, by the name that the page knows. */
  const chosen = new Map<string, string>();

  let awake: number | null = null;
  /** With the screen off, some programs stop drawing themselves, and there would be nothing to see. */
  const keepAwake = ({ stages }: Review) => {
    const isLooking = stages.execute.status === 'running' || stages.design.status === 'running';
    if (isLooking && awake === null) awake = powerSaveBlocker.start('prevent-display-sleep');
    if (!isLooking && awake !== null) {
      powerSaveBlocker.stop(awake);
      awake = null;
    }
  };

  const service = new ReviewService({
    store,
    clones: join(data, 'clones'),
    work,
    canDrive: process.platform === 'win32',
    changed(review) {
      keepAwake(review);
      broadcast<PrReviewerEvent>({ type: 'pr-review', review });
    },
    /** The agent gets no files and no commands of its own: only what this review offers. */
    async ask({ provider, model, effort }, prompt, guest, signal) {
      const cwd = join(data, 'ai', randomUUID());
      await mkdir(cwd, { recursive: true });
      const ticket = agents.invite(guest);
      try {
        const [command, ...args] = runLauncher(launcher);
        const { text, error } = await ask(providers[provider], {
          cwd,
          prompt,
          settings: { model, effort, permission: 'ask' },
          tools: false,
          servers: { [AGENT_SERVER]: { command, args: [...args, '--ticket', ticket, '--only', 'pr-reviewer'] } },
          signal,
        });
        if (error) throw new Error(error);
        return text;
      } finally {
        agents.dismiss(ticket);
        await rm(cwd, { recursive: true, force: true }).catch(() => {});
      }
    },
  });

  async function sourceOf(given: NewSource): Promise<PullSource> {
    if ('address' in given) return { kind: 'github', ...parsePull(given.address)! };
    if ('again' in given) return (await service.open(given.again)).source;
    const path = chosen.get(given.choice);
    if (!path) throw new Error('Escolha a pasta de novo.');
    return { kind: 'local', path, base: given.base, head: given.head };
  }

  const pictureOf = async (id: string, name: string) => `data:image/png;base64,${(await readFile(join(store.picturesOf(id), valid.fileName.parse(name)))).toString('base64')}`;

  register<PrReviewerApi>(PR_REVIEWER_CHANNELS, {
    listReviews: async () => (await service.list()).map((review) => ({ id: review.id, source: review.source, title: review.info?.title ?? '', running: service.isRunning(review.id), verdict: decide(review)?.verdict ?? null, startedAt: review.startedAt })),
    openReview: (id) => service.open(valid.id.parse(id)),
    async chooseRepository() {
      const parent = window();
      const options: OpenDialogOptions = { title: 'Escolher a pasta do repositório', properties: ['openDirectory'] };
      const { filePaths: [path] } = await (parent ? dialog.showOpenDialog(parent, options) : dialog.showOpenDialog(options));
      if (!path) return null;
      const id = randomUUID();
      chosen.set(id, path);
      return { id, name: basename(path) };
    },
    listPulls: (repo) => openPulls(valid.repository.parse(repo)),
    async startReview(source, options) {
      const [given, chosenOptions] = [valid.source.parse(source), valid.options.parse(options)];
      if (!existsSync(launcher)) throw new Error('A ligação dos agentes ainda não existe neste computador. Abra o Revisor de PR pela Dev Workstation.');
      return service.start(await sourceOf(given), chosenOptions);
    },
    answerCommands: async (id, commands) => service.answer(valid.id.parse(id), commands === null ? null : valid.commands.parse(commands)),
    stopReview: () => service.stop(),
    async deleteReview(id) {
      const known = valid.id.parse(id);
      if (service.isRunning(known)) throw new Error('Interrompa a revisão antes.');
      await store.read(known);
      await shell.trashItem(store.folderOf(known));
    },
    picture: pictureOf,
    logs: async (id) => (await readdir(store.logsOf(id)).catch(() => [])).filter((name) => valid.fileName.safeParse(name).success).sort(),
    readLog: async (id, name) => tail(await readText(join(store.logsOf(id), valid.fileName.parse(name))), MAX_LOG),
    async saveReport(id, format) {
      const kind = FORMATS[format];
      if (!kind) throw new Error('Formato desconhecido.');
      const review = await service.open(valid.id.parse(id));
      const content = format === 'json' ? JSON.stringify({ ...review, result: decide(review) }, null, 2) : format === 'markdown' ? toMarkdown(review) : await toHtml(review, (name) => pictureOf(review.id, name).catch(() => null));
      const parent = window();
      const options = { title: 'Salvar o relatório', defaultPath: `Revisão ${nameOfSource(review.source)}.${kind.extension}`.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '-'), filters: [{ name: kind.name, extensions: [kind.extension] }] };
      const { filePath } = await (parent ? dialog.showSaveDialog(parent, options) : dialog.showSaveDialog(options));
      if (!filePath) return null;
      await writeFile(filePath, content);
      return filePath;
    },
    async commentReview(id) {
      const review = await service.open(valid.id.parse(id));
      if (review.source.kind !== 'github') throw new Error('Só uma PR do GitHub recebe comentários.');
      const markdown = toComment(review);
      // The limit of GitHub.
      if (markdown.length > 65_000) throw new Error('O relatório é grande demais para um comentário. Salve-o em Markdown.');
      const parent = window();
      const options: MessageBoxOptions = { type: 'warning', title: 'Revisor de PR', message: `Comentar em ${nameOfSource(review.source)}?`, detail: 'O relatório inteiro, sem as imagens, vai para a PR com a sua conta do GitHub. Quem vê a PR vai poder ler.', buttons: ['Comentar', 'Cancelar'], defaultId: 1, cancelId: 1, noLink: true };
      const { response } = await (parent ? dialog.showMessageBox(parent, options) : dialog.showMessageBox(options));
      if (response !== 0) return false;
      const folder = join(data, 'ai', randomUUID());
      await mkdir(folder, { recursive: true });
      try {
        await writeFile(join(folder, 'relatorio.md'), markdown);
        await comment(review.source, join(folder, 'relatorio.md'));
      } finally {
        await rm(folder, { recursive: true, force: true }).catch(() => {});
      }
      return true;
    },
    savedCommands: async () => Object.keys(await store.commands()).sort(),
    forgetCommands: (repo) => store.keepCommands(repo, null),
  });
  serveAgent(agents);
  return { dispose: () => service.stop() };
}
