import { randomUUID } from 'node:crypto';
import { appendFile, mkdir, rm, stat } from 'node:fs/promises';
import { isAbsolute, join, relative, resolve } from 'node:path';
import { z } from 'zod';
import type { PullSource, Stage } from '@platform/shared/pull';
import { PROVIDERS } from '@platform/shared/provider';
import type { Material } from '@platform/main/pull/prompts';
import { Repository } from '@platform/main/pull/repository';
import { reviewCode } from '@platform/main/pull/stages';
import { parseReply } from '@platform/main/reply';
import type { AiChoice, Options } from '@tool/shared/ipc';
import { COMMANDS, gate, NO_COMMANDS, STAGES, type CommandName, type Commands, type DesignCheck, type Outcome, type Review, type Scenario, type StageId } from '@tool/shared/review';
import { commandsPrompt, designPrompt, executePrompt, scenariosPrompt } from './prompts';
import { runCommand } from './run/commands';
import { picturesOf, Scene, type SceneSetup, type StepMark } from './run/scene';
import type { ReviewStore } from './store';

export const LOG = 'review.log';

const text = z.string().trim().max(6000).catch('');
const severity = z.enum(['critical', 'high', 'medium', 'low']);
const outcome = z.enum(['passed', 'failed', 'blocked', 'untested']);
const line = z.string().max(4000).transform((value) => value.replace(/\s*[\r\n]+\s*/g, ' ').trim()).catch('');
const found: z.ZodType<Commands> = z.object({ folder: line, install: line, build: line, test: line, run: line, notes: text });
const created = z.object({
  scenarios: z
    .array(z.object({ title: z.string().trim().min(1).max(500), category: z.enum(['smoke', 'function', 'error', 'edge', 'data', 'regression', 'interface']), priority: severity, kind: z.enum(['ui', 'tests']), before: text, steps: z.array(z.string().max(4000)).min(1).max(100), expected: text, why: text }))
    .min(1),
});
const executed = z.object({
  status: outcome,
  observed: text,
  steps: z.array(z.object({ step: z.number().int(), status: outcome, note: text })).default([]),
  // One that comes wrong is asked for again: taken as none, it would hide a defect.
  problems: z.array(z.object({ title: z.string().trim().min(1).max(500), severity, text })).default([]),
});
const looked = z.object({
  items: z.array(z.object({ area: z.enum(['visual', 'ux', 'accessibility']), criterion: z.string().trim().min(1).max(1000), status: z.enum(['ok', 'problem', 'unverified']), severity: severity.catch('low'), note: text, fix: text, pictures: z.array(z.string()).catch([]) })).min(1),
});

export interface ServiceTools {
  store: ReviewStore;
  /** Where the copies of the repositories are kept. */
  clones: string;
  /** Where the pull requests are compiled. All of it goes away when the review ends. */
  work: string;
  /** Asks an AI, in a conversation that can only read this code and, with a scene, use the application. */
  ask(ai: AiChoice, prompt: string, guest: { id: string; code: Repository; scene?: Scene }, signal: AbortSignal): Promise<string>;
  /** Whether the application can be used on this computer. */
  canDrive: boolean;
  changed(review: Review): void;
  /** For the tests, that drive nothing. */
  open?: SceneSetup['open'];
}

/** What a review that goes on needs to know. */
interface Job {
  review: Review;
  options: Options;
  controller: AbortController;
  done: Promise<void>;
  answer: ((commands: Commands | null) => void) | null;
}

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));
const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;
/** What the approved commands are kept by. */
export const repositoryOf = (source: PullSource) => (source.kind === 'github' ? source.repo : source.path);
const waiting = (): Review['stages'] => Object.fromEntries(Object.keys(STAGES).map((id) => [id, { status: 'waiting', detail: '' }])) as Review['stages'];

/** Reviews pull requests: reads the code, compiles it, and uses the application. One review at a time. */
export class ReviewService {
  private job: Job | null = null;

  constructor(private readonly tools: ServiceTools) {}

  isRunning = (id: string) => this.job?.review.id === id;

  /** One that was going on when the program ended did not get to say so. */
  private whole(review: Review): Review {
    if (this.isRunning(review.id)) return this.job!.review;
    return review.endedAt ? review : close(review, 'O programa foi fechado antes do fim da revisão.', review.updatedAt);
  }
  list = async (): Promise<Review[]> => (await this.tools.store.list()).map((review) => this.whole(review));
  open = async (id: string): Promise<Review> => (this.isRunning(id) ? this.job!.review : this.whole(await this.tools.store.read(id)));

  /** Resolves when it has begun. What happens next is told by `changed`. */
  async start(source: PullSource, options: Options): Promise<Review> {
    if (this.job) throw new Error('Outra PR está sendo revisada. Espere ela terminar.');
    const now = Date.now();
    const review: Review = { id: randomUUID(), source, info: null, startedAt: now, endedAt: null, stages: waiting(), understanding: null, findings: [], scenarios: [], design: [], runs: [], asking: null, gaps: [], notes: [], by: [], updatedAt: now };
    const job: Job = { review, options, controller: new AbortController(), done: Promise.resolve(), answer: null };
    this.job = job;
    try {
      await this.tools.store.create(review);
    } catch (error) {
      this.job = null;
      throw error;
    }
    job.done = this.run(job);
    return review;
  }

  /** What the user said of the commands. */
  answer(id: string, commands: Commands | null): void {
    if (!this.isRunning(id) || !this.job!.answer) throw new Error('Esta revisão não está esperando os comandos.');
    this.job!.answer(commands);
  }

  async stop(): Promise<void> {
    const { job } = this;
    job?.controller.abort(new Error('A revisão foi interrompida.'));
    await job?.done;
  }

  private async run(job: Job): Promise<void> {
    const work = join(this.tools.work, job.review.id.slice(0, 8));
    const turn = new Turn(job, this.tools, work);
    try {
      await turn.all();
      turn.change((review) => ({ ...review, asking: null, endedAt: Date.now() }));
    } catch (error) {
      turn.say(messageOf(error));
      turn.change((review) => close(review, job.controller.signal.aborted ? 'A revisão foi interrompida antes do fim.' : messageOf(error), Date.now()));
    } finally {
      // Nothing that is still running may write there afterwards.
      job.controller.abort(new Error('A revisão terminou.'));
      await turn.settled();
      await rm(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }).catch((error: unknown) => {
        turn.say(`A pasta ${work} não pôde ser apagada: ${messageOf(error)}`);
      });
      let last = job.review;
      // Still the current one while it is written: what is on the disk until then looks interrupted.
      await this.tools.store.write(last).catch((error: unknown) => (last = { ...last, gaps: [...last.gaps, `Esta revisão não pôde ser guardada, e some quando a ferramenta fechar. ${messageOf(error)}`] }));
      this.job = null;
      this.tools.changed(last);
    }
  }
}

/** Nobody will do the steps that are still waiting. */
const settled = (scenario: Scenario): Scenario => ({ ...scenario, steps: scenario.steps.map((step) => (step.status === 'waiting' ? { ...step, status: 'untested' } : step)) });

function close(review: Review, gap: string, at: number): Review {
  const stages = Object.fromEntries(Object.entries(review.stages).map(([id, stage]) => [id, stage.status === 'waiting' || stage.status === 'running' ? { ...stage, status: 'skipped' } : stage])) as Review['stages'];
  const scenarios = review.scenarios.map((scenario): Scenario => (scenario.status === 'waiting' || scenario.status === 'running' ? settled({ ...scenario, status: 'untested' }) : scenario));
  return { ...review, stages, scenarios, asking: null, gaps: [gap, ...review.gaps], endedAt: at };
}

/** One review, from the beginning to the end. */
class Turn {
  private code!: Repository;
  private material!: Material;
  private readonly signal: AbortSignal;
  private readonly checkout: string;
  private commands: Commands | null = null;
  /** Where the commands run. */
  private folder = '';
  private logging: Promise<unknown> = Promise.resolve();
  private readonly open = new Set<Promise<unknown>>();

  constructor(
    private readonly job: Job,
    private readonly tools: ServiceTools,
    private readonly work: string,
  ) {
    this.signal = job.controller.signal;
    this.checkout = join(work, 'code');
  }

  private get review(): Review {
    return this.job.review;
  }

  change(change: (review: Review) => Review): void {
    this.job.review = { ...change(this.review), updatedAt: Date.now() };
    // The end is told once, when another one can already begin. What cannot be written now is written then.
    if (!this.review.endedAt) this.tools.changed(this.review);
    this.tools.store.write(this.review).catch(() => {});
  }

  say(said: string): void {
    const at = new Date().toLocaleTimeString('pt-BR');
    const file = join(this.tools.store.logsOf(this.review.id), LOG);
    this.logging = this.logging.then(() => appendFile(file, `${at}  ${said}\n`)).catch(() => {});
  }

  /** What may still be going on when the review is given up. */
  private hold<T>(work: Promise<T>): Promise<T> {
    this.open.add(work);
    work.catch(() => {}).finally(() => this.open.delete(work));
    return work;
  }
  async settled(): Promise<void> {
    await Promise.allSettled(this.open);
    await this.logging;
  }

  private readonly stage = (id: StageId, status: Stage['status'], detail = '') => {
    if (status !== 'running') this.say(`${STAGES[id]}: ${{ waiting: 'esperando', done: 'feita', failed: 'falhou', skipped: 'não foi feita' }[status]}. ${detail}`);
    this.change((review) => ({ ...review, stages: { ...review.stages, [id]: { status, detail } } }));
  };
  private readonly gap = (gap: string) => this.change((review) => ({ ...review, gaps: [...review.gaps, gap] }));

  /** A part that fails does not stop the others. It is told, and the pull request cannot be approved. */
  private async part(id: StageId, work: () => Promise<string | void>): Promise<void> {
    this.signal.throwIfAborted();
    this.stage(id, 'running');
    try {
      const detail = await work();
      if (this.review.stages[id].status === 'running') this.stage(id, 'done', detail ?? '');
    } catch (error) {
      this.signal.throwIfAborted();
      this.stage(id, 'failed', messageOf(error));
    }
  }

  async all(): Promise<void> {
    const { options } = this.job;
    await this.part('collect', () => this.collect());
    if (this.review.stages.collect.status === 'failed') {
      for (const id of Object.keys(STAGES) as StageId[]) if (id !== 'collect') this.stage(id, 'skipped');
      return;
    }
    // Asked while the code is read, so the user does not have to come back later.
    const approved = this.hold(options.run ? this.approve() : Promise.resolve(null));
    const names = options.ais.map(({ provider }) => PROVIDERS[provider].name);
    await reviewCode({
      id: this.review.id,
      info: this.code.info,
      diff: this.material.diff,
      reviewers: names,
      deep: options.deep,
      ask: async (who, prompt, by) => {
        const same = options.ais.find(({ provider }) => PROVIDERS[provider].name === by);
        // Another AI is the best one to doubt what this one found.
        const other = options.ais.find((ai) => ai !== same);
        const [first, second] = who === 'verifier' && other ? [other, same] : [same, other];
        return this.ask(who === 'verifier' ? 'Conferência' : 'Código', [first!, second ?? first!], prompt);
      },
      stage: this.stage,
      tell: ({ gap, ...change }) => this.change((review) => ({ ...review, ...change, gaps: gap ? [...review.gaps, gap] : review.gaps })),
      signal: this.signal,
    });
    this.material = { ...this.material, understanding: this.review.understanding };
    await this.part('scenarios', () => this.create());
    let canRun = false;
    await this.part('build', async () => {
      const { detail, ok } = await this.build(approved);
      canRun = ok;
      return detail;
    });
    await this.part('execute', () => this.execute(canRun));
    await this.part('design', () => this.look(canRun));
  }

  private async collect(): Promise<string> {
    this.code = await Repository.open(this.review.source, this.tools.clones, (detail) => this.stage('collect', 'running', detail), this.signal);
    const { info } = this.code;
    this.material = { id: this.review.id, info, diff: await this.code.diff(), understanding: null };
    this.change((review) => ({ ...review, info }));
    return `+${info.additions} −${info.deletions} em ${plural(info.files.length, 'arquivo', 'arquivos')}`;
  }

  // ---- The AIs

  /** Asks the first one, and the second when it cannot answer. */
  private async ask(name: string, order: readonly [AiChoice, AiChoice], prompt: string, scene?: () => Scene): Promise<{ text: string; by: string }> {
    for (const ai of order) {
      const by = PROVIDERS[ai.provider].name;
      this.say(`${name}: ${by} começou.`);
      const own = scene?.();
      try {
        const limit = AbortSignal.timeout(this.job.options.answerLimit * 60_000);
        const said = await this.hold(this.tools.ask(ai, prompt, { id: this.review.id, code: this.code, ...(own && { scene: own }) }, AbortSignal.any([this.signal, limit])));
        this.say(`${name}: ${by} terminou.`);
        if (!this.review.by.includes(by)) this.change((review) => ({ ...review, by: [...review.by, by] }));
        return { text: said, by };
      } catch (error) {
        this.signal.throwIfAborted();
        this.say(`${name}: ${by} falhou. ${messageOf(error)}`);
        if (ai === order[1]) throw error;
      } finally {
        await own?.close();
      }
    }
    throw new Error('Nenhuma IA respondeu.');
  }

  /** An answer in the wrong form is asked for once more. */
  private async answer<T>(name: string, first: number, prompt: string, schema: z.ZodType<T>, scene?: () => Scene): Promise<{ reply: T; by: string }> {
    const { ais } = this.job.options;
    const mine = ais[first % ais.length]!;
    const order = [mine, ais.find((ai) => ai !== mine) ?? mine] as const;
    const once = async (at: readonly [AiChoice, AiChoice]) => {
      const { text: said, by } = await this.ask(name, at, prompt, scene);
      try {
        return { reply: parseReply(said, schema), by };
      } catch (error) {
        this.say(`${name}: a resposta veio fora do formato.`);
        throw error;
      }
    };
    try {
      return await once(order);
    } catch {
      this.signal.throwIfAborted();
      return once([order[1], order[0]]);
    }
  }

  private async create(): Promise<string> {
    const most = this.job.options.scenarios;
    const { reply } = await this.answer('Cenários', this.job.options.ais.length - 1, scenariosPrompt(this.material, this.review, most), created);
    const scenarios = reply.scenarios.slice(0, most).map(({ steps, ...scenario }, index): Scenario => ({ ...scenario, id: `C${String(index + 1).padStart(2, '0')}`, steps: steps.map((step) => ({ text: step.replace(/^\s*\d+[.)]\s*/, ''), status: 'waiting', note: '' })), status: 'waiting', observed: '', problems: [], pictures: [], by: '' }));
    this.change((review) => ({ ...review, scenarios }));
    return plural(scenarios.length, 'cenário', 'cenários');
  }

  // ---- The commands

  /** Nothing of the pull request runs before the user agrees, whatever was agreed the other times. */
  private async approve(): Promise<Commands | null> {
    const saved = (await this.tools.store.commands())[repositoryOf(this.review.source)];
    const commands =
      saved ??
      (await this.answer('Comandos', 0, commandsPrompt(this.material), found).then(
        ({ reply }) => ({ ...reply, folder: reply.folder || '.' }),
        (error: unknown) => {
          this.signal.throwIfAborted();
          return { ...NO_COMMANDS, notes: `A IA não descobriu os comandos. ${messageOf(error)}` };
        },
      ));
    this.signal.throwIfAborted();
    const { promise, resolve: answer, reject } = Promise.withResolvers<Commands | null>();
    const stop = () => reject(this.signal.reason as Error);
    this.signal.addEventListener('abort', stop, { once: true });
    this.job.answer = answer;
    this.change((review) => ({ ...review, asking: { commands, saved: saved !== undefined } }));
    try {
      const chosen = await promise;
      if (chosen) await this.tools.store.keepCommands(repositoryOf(this.review.source), chosen);
      return chosen;
    } finally {
      this.job.answer = null;
      this.signal.removeEventListener('abort', stop);
      this.change((review) => ({ ...review, asking: null }));
    }
  }

  private async build(approved: Promise<Commands | null>): Promise<{ detail: string; ok: boolean }> {
    if (this.review.asking) this.stage('build', 'running', 'Esperando você aprovar os comandos');
    const commands = await approved;
    if (!commands) {
      this.gap('O código da PR não foi executado, por escolha sua. O aplicativo não foi testado.');
      this.stage('build', 'skipped', 'Execução não autorizada');
      return { detail: '', ok: false };
    }
    this.commands = commands;
    this.stage('build', 'running', 'Copiando os arquivos');
    await mkdir(this.work, { recursive: true });
    await this.hold(this.code.checkout(this.checkout));
    this.folder = resolve(this.checkout, commands.folder || '.');
    const way = relative(this.checkout, this.folder);
    if (way.startsWith('..') || isAbsolute(way)) throw new Error('A pasta dos comandos fica fora do código da PR.');
    if (!(await stat(this.folder).catch(() => null))?.isDirectory()) throw new Error(`A pasta ${commands.folder} não existe na PR.`);

    for (const name of ['install', 'build', 'test'] as const) {
      const command = commands[name].trim();
      if (!command) continue;
      this.stage('build', 'running', COMMANDS[name]);
      if (!(await this.command(name, command)) && name !== 'test') {
        this.stage('build', 'failed', `${COMMANDS[name]}: falhou`);
        return { detail: '', ok: false };
      }
    }
    const detail = this.review.runs.map(({ name, ok }) => `${COMMANDS[name]}: ${ok ? 'certo' : 'falhou'}`).join(', ') || 'Nenhum comando de compilação';
    if (!commands.run.trim()) this.gap('Não há comando para abrir o app. Os cenários de interface não foram testados.');
    else if (!this.tools.canDrive) this.gap('O app só pode ser testado no Windows. Os cenários de interface não foram testados.');
    return { detail, ok: Boolean(commands.run.trim()) && this.tools.canDrive };
  }

  private async command(name: CommandName, command: string): Promise<boolean> {
    const logs = this.tools.store.logsOf(this.review.id);
    const run = (log: string) => this.hold(runCommand(command, { cwd: this.folder, log: join(logs, log), limit: this.job.options.commandLimit * 60_000, signal: this.signal }));
    this.say(`${COMMANDS[name]}: ${command}`);
    let log = `${name}.log`;
    let ended = await run(log);
    if (ended.code !== 0 && name === 'test') {
      // A test with a limit of time fails when the computer is busy. Only what fails twice counts.
      this.say('Testes: falharam. Rodando de novo, para descartar instabilidade.');
      this.stage('build', 'running', 'Testes, pela segunda vez');
      log = 'test-2.log';
      ended = await run(log);
      if (ended.code === 0) this.change((review) => ({ ...review, notes: [...review.notes, 'Os testes do projeto são instáveis: falharam na primeira vez e passaram na segunda. Veja test.log.'] }));
    }
    const ok = ended.code === 0;
    this.change((review) => ({ ...review, runs: [...review.runs, { name, command, ok, code: ended.code, seconds: ended.seconds, log }] }));
    return ok;
  }

  // ---- The application

  /** Each conversation begins with the application closed and with no data. */
  private scene(prefix: string, name: string, onStep: (mark: StepMark) => void): Scene {
    const { store, open } = this.tools;
    const { id } = this.review;
    return new Scene({ run: this.commands!.run, folder: this.folder, pictures: store.picturesOf(id), logs: store.logsOf(id), prefix, work: this.work, onStep, onAction: (action) => this.say(`${name}: ${action}`), ...(open && { open }) });
  }

  private readonly scenario = (id: string, change: (scenario: Scenario) => Scenario) => this.change((review) => ({ ...review, scenarios: review.scenarios.map((scenario) => (scenario.id === id ? change(scenario) : scenario)) }));

  private async execute(canRun: boolean): Promise<string | void> {
    const { scenarios, runs } = this.review;
    if (!scenarios.length) return this.stage('execute', 'skipped', 'Nenhum cenário');
    const broken = runs.some(({ name, ok }) => !ok && name !== 'test');
    const testsPassed = runs.some(({ name, ok }) => name === 'test' && ok);
    let ran = 0;
    for (const [index, { id, kind }] of scenarios.entries()) {
      this.signal.throwIfAborted();
      if (!canRun && (kind === 'ui' || !testsPassed)) {
        this.scenario(id, (now) => settled({ ...now, status: broken ? 'blocked' : 'untested', observed: broken ? 'A PR não compilou.' : 'O app não foi executado nesta revisão.' }));
        continue;
      }
      ran += 1;
      this.stage('execute', 'running', `${index + 1} de ${scenarios.length}`);
      await this.perform(id, index, testsPassed);
    }
    const count = (status: Outcome) => this.review.scenarios.filter((scenario) => scenario.status === status).length;
    if (!ran) return this.stage('execute', 'skipped', 'O app não foi executado');
    return `${count('passed')} de ${scenarios.length} passaram, ${plural(count('failed'), 'falhou', 'falharam')}`;
  }

  private async perform(id: string, index: number, testsPassed: boolean): Promise<void> {
    const prefix = `${id.toLowerCase()}-`;
    const pictures = () => picturesOf(this.tools.store.picturesOf(this.review.id), prefix);
    const mark = (scenario: Scenario, { step, status, note }: StepMark): Scenario => ({ ...scenario, steps: scenario.steps.map((known, at) => (at === step - 1 ? { ...known, status, note: note || known.note } : known)) });
    let marks: StepMark[] = [];
    let last: Scene | null = null;
    const attempt = async () => {
      const scenario = this.review.scenarios[index]!;
      const { reply, by } = await this.answer(id, index, executePrompt({ ...this.material, diff: '' }, this.review, this.commands!.run, scenario), executed, () => {
        // Whoever tries again begins from nothing.
        marks = [];
        this.scenario(id, (now) => ({ ...now, status: 'running', steps: now.steps.map((step) => ({ ...step, status: 'waiting', note: '' })) }));
        return (last = this.scene(prefix, id, (told) => {
          marks.push(told);
          this.scenario(id, (now) => mark(now, told));
        }));
      });
      return { reply, by, spoiled: reply.status !== 'passed' && last!.disturbed };
    };
    try {
      let result = await attempt();
      if (result.spoiled) {
        this.say(`${id}: outra janela atrapalhou o teste. Fazendo de novo.`);
        result = await attempt();
      }
      const { reply, by, spoiled } = result;
      this.scenario(id, (now) => {
        // What was told at the moment counts more than what was summed up later.
        const marked = [...reply.steps, ...marks].reduce(mark, now);
        const status = spoiled ? 'blocked' : reply.status;
        const observed = spoiled ? `O uso do computador atrapalhou as duas tentativas, então o resultado não é confiável. ${reply.observed}` : reply.observed;
        return gate({ ...settled(marked), status, observed, problems: reply.problems, pictures: pictures(), by }, testsPassed);
      });
    } catch (error) {
      this.signal.throwIfAborted();
      this.scenario(id, (now) => settled({ ...now, status: 'untested', observed: `A IA não terminou: ${messageOf(error)}`, pictures: pictures() }));
    }
  }

  private async look(canRun: boolean): Promise<string | void> {
    if (!canRun) return this.stage('design', 'skipped', 'O app não foi executado');
    if (this.review.understanding?.impact === 'none') return this.stage('design', 'skipped', 'A PR não muda a interface');
    const { reply } = await this.answer('Visual', 0, designPrompt({ ...this.material, diff: '' }, this.review, this.commands!.run), looked, () => this.scene('visual-', 'Visual', () => {}));
    const taken = picturesOf(this.tools.store.picturesOf(this.review.id), 'visual-');
    // Only what was really taken is a proof.
    const design = reply.items.map((item): DesignCheck => ({ ...item, pictures: taken.filter((name) => item.pictures.some((told) => told.split(/[\\/]/).at(-1) === name)) }));
    this.change((review) => ({ ...review, design }));
    return `${plural(design.filter(({ status }) => status === 'problem').length, 'problema', 'problemas')} em ${plural(design.length, 'critério', 'critérios')}`;
  }
}
