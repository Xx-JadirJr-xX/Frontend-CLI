import { randomUUID } from 'node:crypto';
import { stat } from 'node:fs/promises';
import { isAbsolute } from 'node:path';
import type { AgentCall, AgentHandler } from '@platform/main/app/agent-door';
import type { AgentContent } from '@platform/shared/agent';
import type { DesignerReviewApi } from '@tool/shared/ipc';
import { PROPERTIES, REFERENCE_KINDS, SEVERITIES, statusOf, type Finding, type Project, type Run, type Screen, type ScreenResult, type Step, type StepAction } from '@tool/shared/model';
import { withRisk } from '@tool/shared/risk';
import { newId } from '@tool/shared/screens';
import { describeStep, inSentence } from '@tool/shared/steps';
import { coverageOf, inShort, VERDICTS, type Latest } from '@tool/shared/coverage';
import { fileOf, nameOfTarget } from '@tool/shared/target';
import { listControls, toStep } from '../ai/navigate';
import { fence } from '@platform/main/reply';
import { needsConsent } from '../ai/risk';
import type { Control } from '../browser/schema';
import { isSite } from '../browser/sessions';
import { follow } from '../review';
import type { Target } from '../target';
import type { OpenWindow } from '../windows/schema';
import { ACTIONS, type ActionName, type InputOf } from './actions';
import { READING, readCode } from '@platform/main/pull/reading';
import type { Repository } from '@platform/main/pull/repository';

/** Someone who left the agent with a window open gets it back after this. */
const IDLE = 10 * 60_000;
const PER_PAGE = 60;

export interface AgentTools {
  /** The same that the page uses, so both follow the same rules. */
  api: DesignerReviewApi;
  /** As the `run` of the page, but the agent can give up on it. */
  compare(projectId: string, screenIds: string[], options: { links: boolean }, signal: AbortSignal): Promise<Run | null>;
  /** Runs something that takes long, telling the user, who can stop it. */
  busy<T>(text: string, start: (signal: AbortSignal, say: (text: string) => void) => Promise<T>): Promise<T>;
  /** Asks the user, in a window of the system. */
  confirm(message: string, detail: string, yes: string, signal?: AbortSignal): Promise<boolean>;
  waitForUser(signal: AbortSignal, say: (text: string) => void): (text: string) => Promise<void>;
  /** The windows that are open now, and a way to choose one as if the user had picked it. */
  windows(): Promise<OpenWindow[]>;
  chooseWindow(window: Pick<OpenWindow, 'program' | 'title'> & Partial<OpenWindow>): string;
  choosePrototype(path: string): string;
  openSide(project: Project, screen: Screen, side: 'reference' | 'target', signal: AbortSignal, visible: boolean): Promise<{ target: Target; close: () => void }>;
  keepSteps(projectId: string, screenId: string, steps: Step[], side: 'reference' | 'target'): Promise<Project>;
  addScreen(projectId: string, boardId: string, title: string): Promise<Screen>;
  change(projectId: string, change: (project: Project) => Project): Promise<Project>;
  saveRun(projectId: string, run: Run): Promise<void>;
  /** Shows the page what changed. */
  changed(projectId: string): void;
}

/** One side of a screen, open for the agent. */
interface Session {
  /** The conversation that opened it. No other can use it. */
  owner: object;
  project: Project;
  screen: Screen;
  side: 'reference' | 'target';
  target: Target;
  steps: Step[];
  /** The steps that the user had to allow. */
  consented: Set<string>;
  controls: Control[];
  signal: AbortSignal;
  /** Whether the user can use it too. A program of Windows always is. */
  visible: boolean;
  say: (text: string) => void;
  end: () => Promise<void>;
}

const words = (text: string): AgentContent => ({ type: 'text', text });
/** Fails as soon as the signal does. */
const aborted = (signal: AbortSignal) =>
  new Promise<never>((_resolve, reject) => {
    if (signal.aborted) reject(signal.reason as Error);
    signal.addEventListener('abort', () => reject(signal.reason as Error), { once: true });
  });
const picture = (png: Buffer): AgentContent => ({ type: 'image', data: png.toString('base64'), mimeType: 'image/png' });
const isPrototypeReal = (project: Project) => project.reference.kind === 'site';
const NAMES = { target: 'a aplicação', reference: 'o protótipo' };
const listed = (steps: Step[]) => (steps.length ? steps.map(inSentence).join('; ') : 'nenhum');

/** What an agent of outside can do with the reviews. One thing at a time, and always in sight of the user. */
export class AgentService implements AgentHandler {
  private session: Session | null = null;
  /** The reviews that the user let each conversation use, for as long as it lasts. */
  private readonly allowed = new WeakMap<object, Set<string>>();
  /** The reviews that this tool itself gave to an agent, by the ticket it has. */
  private readonly tickets = new Map<string, string>();
  /** The code that a conversation of this tool may read, by the ticket it has. It can do nothing else. */
  private readonly readers = new Map<string, { id: string; code: Repository }>();
  private queue: Promise<unknown> = Promise.resolve();
  private idle: NodeJS.Timeout | undefined;

  constructor(private readonly tools: AgentTools) {}

  call = (by: AgentCall): Promise<AgentContent[]> => {
    const reader = by.ticket === undefined ? undefined : this.readers.get(by.ticket);
    // Several read at once, and none of them touches what is open.
    if (reader || Object.hasOwn(READING, by.action)) return this.readFor(reader, by);
    const next = this.queue.then(async () => {
      by.signal.throwIfAborted();
      clearTimeout(this.idle);
      try {
        return await this.answer(by);
      } finally {
        this.idle = setTimeout(() => void this.session?.end(), IDLE);
      }
    });
    this.queue = next.catch(() => {});
    return next;
  };

  /** Lets a conversation that the user started here use a review, without asking them again. */
  invite(projectId: string): string {
    const ticket = randomUUID();
    this.tickets.set(ticket, projectId);
    return ticket;
  }
  dismiss = (ticket: string): void => {
    this.tickets.delete(ticket);
    this.readers.delete(ticket);
  };

  /** Lets a conversation read the code of a pull request, and do nothing else: what it reads may try to give it orders. */
  inviteReader(id: string, code: Repository): string {
    const ticket = randomUUID();
    this.readers.set(ticket, { id, code });
    return ticket;
  }
  private async readFor(reader: { id: string; code: Repository } | undefined, { action, input: raw }: AgentCall): Promise<AgentContent[]> {
    if (!reader) throw new Error('Esta ação só existe na revisão de uma PR, que o usuário começa na Designer Review.');
    if (!Object.hasOwn(READING, action)) throw new Error('Na revisão de uma PR, use só as ações que começam com `code_`.');
    const name = action as keyof typeof READING;
    const input = this.check(name, raw);
    if (input.pull !== reader.id) throw new Error('Esta não é a PR que você está revisando.');
    return readCode(name, input, reader.code);
  }

  onLeave = (connection: object): void => {
    this.allowed.delete(connection);
    if (this.session?.owner === connection) void this.session.end();
  };

  private allow({ connection }: AgentCall, projectId: string): void {
    this.allowed.set(connection, (this.allowed.get(connection) ?? new Set()).add(projectId));
  }

  private answer(by: AgentCall): Promise<AgentContent[]> {
    const { action, input: raw } = by;
    if (!Object.hasOwn(ACTIONS, action)) throw new Error(`Não existe a ação ${action}.`);
    // The ones that read code were answered before.
    const name = action as Exclude<ActionName, keyof typeof READING>;
    // Each one takes what its own schema says.
    return (this[name] as (input: unknown, by: AgentCall) => Promise<AgentContent[]>)(this.check(name, raw), by);
  }
  private check<N extends ActionName>(name: N, raw: unknown): InputOf<N> {
    const { success, data, error } = ACTIONS[name].input.safeParse(raw);
    if (!success) throw new Error(`O pedido está errado. ${error.issues.map(({ path, message }) => `${path.join('.')}: ${message}`).join('; ')}`);
    return data as InputOf<N>;
  }

  private async read(id: string, by: AgentCall): Promise<Project> {
    const { project } = await this.tools.api.openProject(id);
    const isInvited = by.ticket !== undefined && this.tickets.get(by.ticket) === id;
    if (!isInvited && !this.allowed.get(by.connection)?.has(id)) {
      const yes = await this.tools.confirm(`${by.agent} quer usar a revisão “${project.name}”`, `Aplicação: ${nameOfTarget(project.target)}\n\nEle vai ver, clicar e digitar na aplicação e no protótipo. As imagens e os textos dos dois vão para a IA que você usa nele.\n\nEle não digita senhas, e pede a sua permissão antes de enviar, comprar ou apagar. A permissão vale até a conversa dele terminar.`, 'Permitir', by.signal);
      by.signal.throwIfAborted();
      if (!yes) throw new Error('O usuário não permitiu usar esta revisão. Pergunte a ele antes de tentar de novo.');
      this.allow(by, id);
    }
    return project;
  }
  private screenOf(project: Project, id: string): Screen {
    const screen = project.screens.find((candidate) => candidate.id === id);
    if (!screen) throw new Error('Essa tela não está na revisão. Veja os ids em `review`.');
    return screen;
  }

  /** The last time each screen was compared, whatever the run. */
  private async results(project: Project): Promise<Map<string, { run: Run; result: ScreenResult }>> {
    const found = new Map<string, { run: Run; result: ScreenResult }>();
    const { runs } = await this.tools.api.openProject(project.id);
    for (const { id } of runs) {
      if (project.screens.every((screen) => found.has(screen.id))) break;
      const run = await this.tools.api.getRun(project.id, id).catch(() => null);
      for (const result of run?.screens ?? []) if (!found.has(result.screenId)) found.set(result.screenId, { run: run!, result });
    }
    return found;
  }

  // ---- The reviews

  async reviews(): Promise<AgentContent[]> {
    const all = await this.tools.api.listProjects();
    return [words(all.length ? all.map(({ id, name, screens }) => `- ${id}: “${name}”, ${screens} ${screens === 1 ? 'tela' : 'telas'}`).join('\n') : 'Nenhuma revisão ainda. Crie uma com `create_review`.')];
  }

  async create_review({ name, prototype, application, title_bar: frame = false }: InputOf<'create_review'>, by: AgentCall): Promise<AgentContent[]> {
    await this.leave(by);
    const { api, windows, chooseWindow, choosePrototype, confirm } = this.tools;
    if (!isSite(prototype) && !(isAbsolute(prototype) && (await stat(prototype).catch(() => null)))) throw new Error(`Não há nada em ${prototype}. Dê o caminho completo do protótipo, ou o endereço dele.`);
    let target: Parameters<typeof api.createProject>[0]['target'];
    let shown = application;
    if (isSite(application)) target = application;
    else {
      const wanted = application.toLowerCase();
      const isFile = isAbsolute(application) && wanted.endsWith('.exe');
      const found = (await windows()).filter(({ title, program }) => (isFile ? program.toLowerCase() === wanted : title.toLowerCase().includes(wanted)));
      // Which ones they are is not told: the titles of what the user has open are theirs.
      if (found.length > 1) throw new Error(`${found.length} janelas combinam com isso. Dê um trecho maior do título, ou peça ao usuário para fechar as outras.`);
      const [window] = found;
      if (!window && !isFile) throw new Error('Nenhuma janela aberta tem isso no título. Peça ao usuário para abrir o programa, ou dê o caminho completo do .exe.');
      if (!window && !(await stat(application).catch(() => null))) throw new Error(`Não existe ${application}.`);
      target = { choice: chooseWindow(window ?? { program: application, title: '' }) };
      shown = window ? `janela “${window.title}”, de ${fileOf(window.program)}` : application;
    }
    const yes = await confirm(`${by.agent} quer criar a revisão “${name}”`, `Protótipo: ${prototype}\nAplicação: ${shown}\n\nEle vai ver, clicar e digitar nos dois. As imagens e os textos vão para a IA que você usa nele.\n\nEle não digita senhas, e pede a sua permissão antes de enviar, comprar ou apagar.`, 'Permitir', by.signal);
    by.signal.throwIfAborted();
    if (!yes) throw new Error('O usuário não permitiu. Pergunte a ele o que comparar.');
    const project = await api.createProject({ name, reference: isSite(prototype) ? { url: prototype } : { choice: choosePrototype(prototype) }, target });
    this.allow(by, project.id);
    if (frame && project.target.kind === 'window') await api.updateProject(project.id, { frame });
    this.tools.changed(project.id);
    return this.review({ review: project.id }, by);
  }

  async review({ review }: InputOf<'review'>, by: AgentCall): Promise<AgentContent[]> {
    const project = await this.read(review, by);
    const results = await this.results(project);
    const { reference, target } = project;
    const { rule, wrap } = fence();
    const screens = project.screens.map((screen) => {
      const known = results.get(screen.id)?.result;
      const last = !known ? 'nunca comparada' : known.error ? `não foi possível comparar: ${known.error}` : `${this.openOf(project, known).length} diferenças`;
      return `- ${screen.id}: “${screen.title}”, da tela do protótipo ${screen.boardId}, ${screen.width} × ${screen.height}. Última comparação: ${last}.\n  Passos na aplicação: ${listed(screen.steps)}. No protótipo: ${listed(screen.referenceSteps)}.`;
    });
    return [
      words(
        [
          `Revisão ${project.id}: “${project.name}”`,
          rule,
          `Protótipo: ${REFERENCE_KINDS[reference.kind]}. Aplicação: ${target.kind === 'window' ? `programa do Windows, ${nameOfTarget(target)}` : target.url}.`,
          `Telas do protótipo:\n${wrap(reference.boards.map((board) => `- ${board.id}: “${board.title}”, ${board.width} × ${board.height}${board.scrolls ? ', página que rola' : ''}${board.kind === 'image' ? ', imagem' : ''}`).join('\n'))}`,
          `Telas comparadas:\n${wrap(screens.join('\n'))}`,
          ...(reference.notes.length ? [`Avisos ao ler o protótipo:\n${wrap(reference.notes.join('\n'))}`] : []),
        ].join('\n\n'),
      ),
    ];
  }

  async add_screen({ review, board, title }: InputOf<'add_screen'>, by: AgentCall): Promise<AgentContent[]> {
    await this.read(review, by);
    const screen = await this.tools.addScreen(review, board, title);
    this.tools.changed(review);
    return [words(`Tela ${screen.id} criada: “${screen.title}”. Abra cada lado, chegue ao estado que ela representa e guarde os passos.`)];
  }

  // ---- What is open

  async open({ review, screen: id, side: chosen, from_start: fromStart = false }: InputOf<'open'>, by: AgentCall): Promise<AgentContent[]> {
    const project = await this.read(review, by);
    const screen = this.screenOf(project, id);
    const side = chosen === 'prototype' ? 'reference' : 'target';
    const steps = fromStart ? [] : side === 'target' ? screen.steps : screen.referenceSteps;
    const risky = side === 'target' || isPrototypeReal(project) ? steps.filter((step) => step.risky) : [];
    if (risky.length && !(await this.tools.confirm('Estes passos podem comprar, apagar ou sair da conta. Repetir?', risky.map(describeStep).join('\n'), 'Repetir os passos', by.signal))) throw new Error('O usuário não permitiu repetir os passos guardados.');
    by.signal.throwIfAborted();
    const notes = await this.start({ project, screen, side, steps, consented: new Set(), visible: steps.some((step) => step.do === 'type' && step.secret) }, by);
    return this.seen(by, [`Aberto: ${NAMES[side]}, na tela “${screen.title}”.`, ...notes]);
  }

  /** Opens one side and does the steps. Returns what is worth telling about them. */
  private async start(wanted: Pick<Session, 'project' | 'screen' | 'side' | 'steps' | 'consented' | 'visible'>, by: AgentCall): Promise<string[]> {
    await this.leave(by);
    const { project, screen, side, steps, visible } = wanted;
    const opened = Promise.withResolvers<string[]>();
    const what = NAMES[side];
    const ended = Promise.withResolvers<void>();
    // Lasts for as long as it is open, so the user sees it, can stop it, and starts nothing over it.
    const work = this.tools.busy(`${by.agent} está abrindo ${what}`, async (stopped, say) => {
      const { target, close } = await this.tools.openSide(project, screen, side, stopped, visible);
      try {
        // Until it is open, whoever gives up on the request gives up on this.
        const opening = AbortSignal.any([stopped, by.signal]);
        const go = async () => {
          if (side === 'target') await target.open(screen.url);
          return follow(target, steps, this.tools.waitForUser(opening, say));
        };
        const notes = await Promise.race([go(), aborted(opening)]);
        const end = async () => {
          ended.resolve();
          await work.catch(() => {});
        };
        this.session = { ...wanted, owner: by.connection, target, steps: [...steps], controls: [], signal: stopped, visible: visible || (project.target.kind === 'window' && side === 'target'), say, end };
        say(`${by.agent} está usando ${what}`);
        opened.resolve(notes);
        await Promise.race([ended.promise, new Promise((resolve) => stopped.addEventListener('abort', resolve, { once: true }))]);
      } finally {
        this.session = null;
        close();
      }
    });
    work.catch(opened.reject);
    return opened.promise;
  }

  /** The picture and the list, after whatever was done. */
  private async seen(by: AgentCall, told: string[] = []): Promise<AgentContent[]> {
    const { target } = this.here(by);
    const shot = await target.glance();
    const controls = await target.controls();
    // It may have been closed meanwhile.
    this.here(by).controls = controls;
    const { rule, wrap } = fence();
    return [words([...told, rule, wrap(`${target.place()}\n${listControls(controls) || '(nada que possa ser usado)'}`)].join('\n\n')), picture(shot)];
  }
  /** Closes what this conversation has open, to go on to something else. */
  private async leave({ connection }: AgentCall): Promise<void> {
    if (this.session && this.session.owner !== connection) throw new Error('Outro agente está usando a ferramenta agora. Espere ele terminar.');
    await this.session?.end();
  }
  private here({ connection }: AgentCall): Session {
    if (this.session?.owner !== connection) throw new Error('Não há nada aberto. O usuário pode ter interrompido, ou passou muito tempo. Use `open`.');
    return this.session;
  }

  look = (_: InputOf<'look'>, by: AgentCall): Promise<AgentContent[]> => this.seen(by);

  async act({ action, element, text, key }: InputOf<'act'>, by: AgentCall): Promise<AgentContent[]> {
    const { target, controls, side, project } = this.here(by);
    let step: StepAction;
    let control: Control | null = null;
    if (action === 'go') {
      if (side === 'target' ? project.target.kind !== 'site' : !isPrototypeReal(project)) throw new Error('Só em sites. Use o que há na tela.');
      const url = URL.parse(text ?? '', target.place());
      if (!url || url.origin !== new URL(target.place()).origin) throw new Error('Só para outro endereço do mesmo site.');
      step = { do: 'open', url: url.href };
    } else if (action === 'ask_user') {
      const field = controls[element ?? -1];
      if (!field || field.kind === 'press') throw new Error('Diga o número do campo que o usuário deve preencher.');
      const { role, name, text: written, path, x, y } = field;
      step = { do: 'type', on: { role, name, text: written, path, x, y }, text: '', secret: true };
    } else {
      const chosen = toStep({ action, element, text, key }, controls);
      if (typeof chosen === 'string') throw new Error(chosen);
      ({ step, control } = chosen);
    }
    const next = withRisk(step, newId());
    const isReal = side === 'target' || isPrototypeReal(project);
    const why = isReal ? needsConsent(step, control, target.place()) : null;
    if (why && !(await this.tools.confirm(`${by.agent} quer: ${inSentence(next)}`, `${why}\n\nPermita só se isso não causar nada que você não queira.`, 'Permitir', by.signal))) throw new Error(`O usuário não permitiu ${inSentence(next)}. Procure outro caminho.`);
    by.signal.throwIfAborted();
    // The user needs to see the page to type in it.
    if (action === 'ask_user' && !this.here(by).visible) await this.start({ ...this.here(by), visible: true }, by);
    const now = this.here(by);
    now.say(`${by.agent}: ${inSentence(next)}`);
    if (action === 'ask_user') {
      try {
        await follow(now.target, [next], this.tools.waitForUser(AbortSignal.any([now.signal, by.signal]), now.say));
      } finally {
        if (!now.signal.aborted) now.say(`${by.agent} está usando ${NAMES[side]}`);
      }
    } else await now.target.act(step);
    now.steps.push(next);
    if (why) now.consented.add(next.id);
    return this.seen(by, [`Feito: ${inSentence(next)}.`]);
  }

  async keep_steps(_: InputOf<'keep_steps'>, by: AgentCall): Promise<AgentContent[]> {
    const { project, screen: { id }, steps, side, consented } = this.here(by);
    const screen = this.screenOf((await this.tools.api.openProject(project.id)).project, id);
    const before = side === 'target' ? screen.steps : screen.referenceSteps;
    const isSame = before.length === steps.length && before.every((step, at) => step.id === steps[at]!.id);
    // What the user recorded is theirs, and what they allowed once will now happen each time.
    const lost = !isSame && before.length ? `Estes passos serão trocados:\n${before.map(describeStep).join('\n')}` : '';
    const repeated = steps.filter((step) => consented.has(step.id));
    const again = repeated.length ? `Estes serão repetidos a cada comparação:\n${repeated.map(describeStep).join('\n')}` : '';
    if ((lost || again) && !(await this.tools.confirm(`${by.agent} quer guardar ${steps.length} passos até “${screen.title}”`, [lost, again].filter(Boolean).join('\n\n'), 'Guardar', by.signal))) throw new Error('O usuário não quis guardar estes passos. Os de antes continuam.');
    by.signal.throwIfAborted();
    await this.tools.keepSteps(project.id, screen.id, steps, side);
    this.tools.changed(project.id);
    return [words(`Guardado como o caminho até “${screen.title}” ${side === 'target' ? 'na aplicação' : 'no protótipo'}: ${listed(steps)}.`)];
  }

  async close(_: InputOf<'close'>, by: AgentCall): Promise<AgentContent[]> {
    await this.leave(by);
    return [words('Fechado.')];
  }

  // ---- The comparison

  /** What is different, but for what the user chose to ignore. The worst first. */
  private openOf(project: Project, result: ScreenResult): Finding[] {
    const order = Object.keys(SEVERITIES);
    return result.findings.filter((finding) => statusOf(result.screenId, finding, project.decisions) !== 'ignored').sort((a, b) => order.indexOf(a.severity) - order.indexOf(b.severity));
  }

  async compare({ review, screens, links = false }: InputOf<'compare'>, by: AgentCall): Promise<AgentContent[]> {
    const project = await this.read(review, by);
    await this.leave(by);
    const chosen = screens?.length ? screens.map((id) => this.screenOf(project, id)) : project.screens;
    const run = await this.tools.compare(review, chosen.map(({ id }) => id), { links }, by.signal);
    if (!run) throw new Error('O usuário interrompeu a comparação. Nada foi verificado.');
    this.tools.changed(review);
    const lines = run.screens.map((result) => {
      if (result.error) return `- ${result.screenId}, “${result.title}”: NÃO VERIFICADA. ${result.error}`;
      const open = this.openOf(project, result);
      const ignored = result.findings.length - open.length;
      return `- ${result.screenId}, “${result.title}”: ${open.length ? `${open.length} diferenças` : 'nenhuma diferença'}${ignored ? `, e ${ignored} que o usuário ignorou` : ''}.${result.notes.map((note) => `\n  Aviso: ${note}`).join('')}`;
    });
    const { rule, wrap } = fence();
    return [words(`Comparadas ${run.screens.length} telas. Leia cada uma com \`result\`.\n\n${rule}\n\n${wrap(lines.join('\n'))}`)];
  }

  private async lastOf(review: string, screen: string, by: AgentCall) {
    const project = await this.read(review, by);
    const { title } = this.screenOf(project, screen);
    const known = (await this.results(project)).get(screen);
    if (!known) throw new Error(`“${title}” ainda não foi comparada. Use \`compare\`.`);
    return { project, ...known };
  }

  async result({ review, screen, skip = 0 }: InputOf<'result'>, by: AgentCall): Promise<AgentContent[]> {
    const { project, run, result } = await this.lastOf(review, screen, by);
    if (result.error) return [words(`“${result.title}” NÃO FOI VERIFICADA. ${result.error}`)];
    const open = this.openOf(project, result);
    const { rule, wrap } = fence();
    const lines = open.slice(skip, skip + PER_PAGE).map((finding) => {
      const { severity, property, subject, text, reference, target, opinion } = finding;
      const at = target ?? reference;
      return `[${result.findings.indexOf(finding)}] ${SEVERITIES[severity]}, ${PROPERTIES[property].toLowerCase()}. ${subject}: ${text}${at ? ` (em ${Math.round(at.x)}, ${Math.round(at.y)})` : ''}${opinion ? `. Opinião: ${opinion.verdict}` : ''}`;
    });
    const left = open.length - skip - lines.length;
    return [words([`Execução ${run.id}. “${result.title}”: ${open.length ? `${open.length} diferenças, medidas nos dois lados.` : result.findings.length ? `nenhuma diferença além das ${result.findings.length} que o usuário escolheu ignorar.` : 'nenhuma diferença. A tela está igual ao protótipo.'}`, rule, wrap([...lines, ...result.notes.map((note) => `Aviso: ${note}`)].join('\n') || '(nada)'), ...(left > 0 ? [`Faltam ${left}. Continue com skip ${skip + lines.length}.`] : [])].join('\n\n'))];
  }

  async opine({ review, screen, run: runId, opinions, summary }: InputOf<'opine'>, by: AgentCall): Promise<AgentContent[]> {
    const { project, run, result } = await this.lastOf(review, screen, by);
    // The numbers are only of that run, where they never change.
    if (run.id !== runId) throw new Error('A tela foi comparada de novo depois. Leia `result` outra vez.');
    const open = new Set(this.openOf(project, result));
    const wrong = opinions.filter(({ number }) => !open.has(result.findings[number]!)).map(({ number }) => number);
    if (wrong.length) throw new Error(`Estes números não estão em \`result\`: ${wrong.join(', ')}.`);
    const known = new Map(opinions.map(({ number, verdict, why }) => [result.findings[number]!.key, { verdict, why }]));
    // Only the opinion changes: neither what was measured nor how serious it is.
    const findings = result.findings.map((finding) => ({ ...finding, opinion: known.get(finding.key) ?? finding.opinion }));
    await this.tools.saveRun(review, { ...run, screens: run.screens.map((other) => (other.screenId === screen ? { ...other, findings, summary: summary?.trim() || other.summary } : other)) });
    this.tools.changed(review);
    return [words(`${opinions.length} opiniões guardadas. As diferenças continuam na lista.`)];
  }

  // ---- The review of everything

  async start_audit({ review }: InputOf<'start_audit'>, by: AgentCall): Promise<AgentContent[]> {
    const { reference } = await this.read(review, by);
    await this.tools.change(review, (project) => ({ ...project, audit: { startedAt: Date.now(), endedAt: null, by: by.agent, summary: '', notes: {} } }));
    this.tools.changed(review);
    return [words(`Revisão completa começada, com ${reference.boards.length} telas do protótipo por verificar.`)];
  }

  private async covered(review: string, by: AgentCall) {
    const project = await this.read(review, by);
    const latest: Record<string, Latest> = {};
    for (const [id, { run, result }] of await this.results(project)) latest[id] = { at: run.at, result };
    return { project, coverage: coverageOf(project, latest) };
  }

  async mark({ review, board, status, why }: InputOf<'mark'>, by: AgentCall): Promise<AgentContent[]> {
    const { project, coverage } = await this.covered(review, by);
    if (!project.audit || project.audit.endedAt) throw new Error('Comece uma revisão completa com `start_audit`.');
    const now = coverage.find((item) => item.board.id === board);
    if (!now) throw new Error('Essa tela não existe no protótipo. Veja os ids em `review`.');
    if (now.verdict === 'same' || (now.verdict === 'different' && (status === 'not_implemented' || !now.pending))) throw new Error(`Esta tela já foi medida nesta revisão: ${VERDICTS[now.verdict].toLowerCase()}. ${now.why}`);
    await this.tools.change(review, (next) => ({ ...next, audit: next.audit && { ...next.audit, notes: { ...next.audit.notes, [board]: { status: status === 'not_implemented' ? 'missing' : 'unverified', why, at: Date.now() } } } }));
    this.tools.changed(review);
    return [words(`“${now.board.title}” marcada.`)];
  }

  async coverage({ review }: InputOf<'coverage'>, by: AgentCall): Promise<AgentContent[]> {
    const { coverage } = await this.covered(review, by);
    const { rule, wrap } = fence();
    return [words(`${inShort(coverage)}\n\n${rule}\n\n${wrap(coverage.map(({ board, verdict, why }) => `- ${board.id}, “${board.title}”: ${VERDICTS[verdict]}. ${why}`).join('\n'))}`)];
  }

  async finish({ review, summary }: InputOf<'finish'>, by: AgentCall): Promise<AgentContent[]> {
    const { project, coverage } = await this.covered(review, by);
    const { audit } = project;
    if (!audit || audit.endedAt) throw new Error('Comece uma revisão completa com `start_audit`.');
    const left = coverage.filter(({ pending }) => pending);
    if (left.length) throw new Error(`Faltam ${left.length} telas, ou algum estado delas. Compare cada uma, ou diga com \`mark\` por que não foi possível: ${left.slice(0, 30).map(({ board }) => board.id).join(', ')}`);
    await this.leave(by);
    await this.tools.change(review, (next) => ({ ...next, audit: next.audit && { ...next.audit, endedAt: Date.now(), summary } }));
    this.tools.changed(review);
    return [words(`Revisão terminada. ${inShort(coverage)}. O usuário pode salvar o relatório em **Cobertura**.`)];
  }

  async picture({ review, screen, image }: InputOf<'picture'>, by: AgentCall): Promise<AgentContent[]> {
    const { run, result } = await this.lastOf(review, screen, by);
    if (!result.images) throw new Error('Esta tela não foi comparada, então não há imagem.');
    const file = { prototype: result.images.reference, application: result.images.target, difference: result.images.difference }[image];
    const [, data = ''] = (await this.tools.api.runPicture(review, run.id, file)).split(',');
    return [picture(Buffer.from(data, 'base64'))];
  }
}
