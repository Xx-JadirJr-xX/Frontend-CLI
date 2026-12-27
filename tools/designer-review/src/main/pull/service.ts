import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { ask } from '@platform/main/ask';
import { runLauncher } from '@platform/main/app/agent-launcher';
import type { AgentProvider } from '@platform/main/providers/types';
import { AGENT_SERVER } from '@platform/shared/agent';
import { PROVIDERS, type ProviderId } from '@platform/shared/provider';
import type { AiChoice } from '@tool/shared/ipc';
import type { PullSource, Stage } from '@platform/shared/pull';
import { STAGES, type Pull, type StageId } from '@tool/shared/pull';
import { Repository } from '@platform/main/pull/repository';
import { reviewCode } from '@platform/main/pull/stages';
import { PullStore } from './store';

/** An agent that says nothing for this long has stopped. */
const LONGEST_ANSWER = 20 * 60_000;

export interface PullTools {
  /** Where the pull requests, and the copies of their repositories, are kept. */
  folder: string;
  /** An empty place for one conversation. */
  newFolder(): string;
  launcher: string;
  providers: Record<ProviderId, AgentProvider>;
  /** Gives a conversation the code of a pull request to read, and nothing else. */
  invite(id: string, code: Repository): string;
  dismiss(ticket: string): void;
  /** Compares every screen of a review with its prototype, and asks the AI about what is different. */
  look(projectId: string, ai: AiChoice, signal: AbortSignal, say: (text: string) => void): Promise<{ runId: string; gaps: string[] }>;
  /** What the measures of that time say now, with what the user decided since. */
  see(projectId: string, runId: string): Promise<NonNullable<Pull['visual']>>;
  changed(pull: Pull): void;
}

const waiting = (): Record<StageId, Stage> => Object.fromEntries(Object.keys(STAGES).map((id) => [id, { status: 'waiting', detail: '' }])) as Record<StageId, Stage>;
const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** Reviews of pull requests: the code, by agents that only read it, and the look, against the prototype. */
export class PullService {
  readonly store: PullStore;
  private current: { pull: Pull; controller: AbortController; done: Promise<void> } | null = null;

  /** To begin and to change the prototype go one at a time, so one never works on what the other is about to replace. */
  private turn: Promise<unknown> = Promise.resolve();

  private inTurn<T>(work: () => Promise<T>): Promise<T> {
    const next = this.turn.then(work);
    this.turn = next.catch(() => {});
    return next;
  }

  constructor(private readonly tools: PullTools) {
    this.store = new PullStore(join(tools.folder, 'pulls'));
  }

  isRunning = (id: string) => this.current?.pull.id === id;

  async create(source: PullSource, projectId: string | null): Promise<Pull> {
    const now = Date.now();
    const pull: Pull = { id: randomUUID(), source, projectId, info: null, startedAt: null, endedAt: null, stages: waiting(), understanding: null, findings: [], visual: null, gaps: [], by: [], createdAt: now, updatedAt: now };
    await this.store.write(pull);
    return pull;
  }

  async list(): Promise<Pull[]> {
    return Promise.all((await this.store.list()).map((pull) => this.whole(pull)));
  }

  async open(id: string): Promise<Pull> {
    if (this.current?.pull.id === id) return this.current.pull;
    const pull = await this.whole(await this.store.read(id));
    if (!pull.visual || !pull.projectId) return pull;
    // The run may be gone by now. What was kept of it still counts.
    const visual = await this.tools.see(pull.projectId, pull.visual.runId).catch(() => pull.visual);
    return { ...pull, visual };
  }

  /** One that was going on when the program ended did not get to say so. */
  private async whole(pull: Pull): Promise<Pull> {
    if (this.isRunning(pull.id)) return this.current!.pull;
    return pull.startedAt && !pull.endedAt ? this.over(pull, 'O programa foi fechado antes do fim da revisão.') : pull;
  }

  private over(pull: Pull, gap: string): Pull {
    const stages = Object.fromEntries(Object.entries(pull.stages).map(([id, stage]) => [id, stage.status === 'waiting' || stage.status === 'running' ? { ...stage, status: 'skipped' } : stage])) as Pull['stages'];
    return { ...pull, stages, gaps: [gap, ...pull.gaps], endedAt: Date.now() };
  }

  link = (id: string, projectId: string | null): Promise<Pull> => this.inTurn(() => this.linkNow(id, projectId));
  private async linkNow(id: string, projectId: string | null): Promise<Pull> {
    if (this.isRunning(id)) throw new Error('Espere a revisão terminar.');
    const pull = await this.whole(await this.store.read(id));
    if (pull.projectId === projectId) return this.open(id);
    // What was seen is of the other one. What was found in the code still holds.
    const next: Pull = { ...pull, projectId, visual: null, stages: { ...pull.stages, visual: { status: pull.startedAt ? 'skipped' : 'waiting', detail: '' } } };
    await this.store.write(next);
    return next;
  }

  /** Resolves when it has begun. What happens next is told by `changed`. */
  start = (id: string, ai: AiChoice, verifier: AiChoice): Promise<Pull> => this.inTurn(() => this.startNow(id, ai, verifier));
  private async startNow(id: string, ai: AiChoice, verifier: AiChoice): Promise<Pull> {
    if (this.current) throw new Error('Outra PR está sendo revisada. Espere ela terminar.');
    if (!existsSync(this.tools.launcher)) throw new Error('A ligação dos agentes ainda não existe neste computador. Abra a Dev Workstation 0.4.0 ou mais nova, e abra a Designer Review por ela.');
    const before = await this.store.read(id);
    const names = [...new Set([ai, verifier].map(({ provider }) => PROVIDERS[provider].name))];
    const now = Date.now();
    const pull: Pull = { ...before, startedAt: now, updatedAt: now, endedAt: null, stages: waiting(), understanding: null, findings: [], visual: null, gaps: [], by: names };
    const controller = new AbortController();
    const mine = { pull, controller, done: Promise.resolve() };
    this.current = mine;
    mine.done = this.run(ai, verifier, controller.signal);
    return pull;
  }

  private change(change: (pull: Pull) => Pull): void {
    const { current } = this;
    if (!current) return;
    current.pull = { ...change(current.pull), updatedAt: Date.now() };
    // The end is told once, when another one can already begin. What cannot be written now is written then.
    if (!current.pull.endedAt) this.tools.changed(current.pull);
    this.store.write(current.pull).catch(() => {});
  }

  private readonly stage = (id: StageId, status: Stage['status'], detail = '') => this.change((pull) => ({ ...pull, stages: { ...pull.stages, [id]: { status, detail } } }));

  private async run(ai: AiChoice, verifier: AiChoice, signal: AbortSignal): Promise<void> {
    try {
      // Neither waits for the other: the code is read by agents, and the screens are measured here.
      const results = await Promise.allSettled([this.code(ai, verifier, signal), this.visual(ai, signal)]);
      signal.throwIfAborted();
      for (const result of results) if (result.status === 'rejected') throw result.reason;
      this.change((pull) => ({ ...pull, endedAt: Date.now() }));
    } catch (error) {
      this.change((pull) => this.over(pull, signal.aborted ? 'A revisão foi interrompida antes do fim.' : messageOf(error)));
    } finally {
      let last = this.current!.pull;
      // Still the current one while it is written: what is on the disk until then looks interrupted.
      await this.store.write(last).catch((error: unknown) => (last = { ...last, gaps: [...last.gaps, `Esta revisão não pôde ser guardada, e some quando a ferramenta fechar. ${messageOf(error)}`] }));
      this.current = null;
      this.tools.changed(last);
    }
  }

  private async code(ai: AiChoice, verifier: AiChoice, signal: AbortSignal): Promise<void> {
    const { id, source } = this.current!.pull;
    this.stage('collect', 'running');
    let code: Repository;
    try {
      code = await Repository.open(source, join(this.tools.folder, 'clones'), (text) => this.stage('collect', 'running', text), signal);
    } catch (error) {
      signal.throwIfAborted();
      this.stage('collect', 'failed', messageOf(error));
      for (const name of ['understand', 'code', 'verify'] as const) this.stage(name, 'skipped');
      return;
    }
    const { info } = code;
    this.change((pull) => ({ ...pull, info }));
    this.stage('collect', 'done', `+${info.additions} −${info.deletions} em ${info.files.length} ${info.files.length === 1 ? 'arquivo' : 'arquivos'}`);
    await reviewCode({
      id,
      info,
      diff: await code.diff(),
      reviewers: [PROVIDERS[ai.provider].name],
      ask: async (who, prompt) => {
        const asked = who === 'reviewer' ? ai : verifier;
        return { text: await this.ask(asked, prompt, id, code, signal), by: PROVIDERS[asked.provider].name };
      },
      stage: this.stage,
      tell: ({ gap, ...change }) => this.change((pull) => ({ ...pull, ...change, gaps: gap ? [...pull.gaps, gap] : pull.gaps })),
      signal,
    });
  }

  /** The agent gets no files and no commands: only what reads this pull request. */
  private async ask({ provider, model, effort }: AiChoice, prompt: string, id: string, code: Repository, signal: AbortSignal): Promise<string> {
    const cwd = this.tools.newFolder();
    await mkdir(cwd, { recursive: true });
    const ticket = this.tools.invite(id, code);
    try {
      const [command, ...args] = runLauncher(this.tools.launcher);
      const { text, error } = await ask(this.tools.providers[provider], {
        cwd,
        prompt,
        settings: { model, effort, permission: 'ask' },
        tools: false,
        servers: { [AGENT_SERVER]: { command, args: [...args, '--ticket', ticket, '--only', 'designer-review'] } },
        signal: AbortSignal.any([signal, AbortSignal.timeout(LONGEST_ANSWER)]),
      });
      if (error) throw new Error(error);
      return text;
    } finally {
      this.tools.dismiss(ticket);
      await rm(cwd, { recursive: true, force: true }).catch(() => {});
    }
  }

  private async visual(ai: AiChoice, signal: AbortSignal): Promise<void> {
    const { projectId } = this.current!.pull;
    if (!projectId) return this.stage('visual', 'skipped', 'Nenhuma revisão com protótipo ligada');
    this.stage('visual', 'running');
    try {
      const { runId, gaps } = await this.tools.look(projectId, ai, signal, (text) => this.stage('visual', 'running', text));
      const visual = await this.tools.see(projectId, runId);
      this.change((pull) => ({ ...pull, visual, gaps: [...pull.gaps, ...gaps] }));
      const { length } = visual.screens;
      this.stage('visual', 'done', `${length} ${length === 1 ? 'tela' : 'telas'}`);
    } catch (error) {
      signal.throwIfAborted();
      this.stage('visual', 'failed', messageOf(error));
    }
  }

  async stop(): Promise<void> {
    const { current } = this;
    current?.controller.abort();
    await current?.done;
  }
}
