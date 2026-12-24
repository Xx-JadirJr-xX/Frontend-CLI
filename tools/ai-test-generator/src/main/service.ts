import type { AgentProvider } from '@platform/main/providers/types';
import { pathKey } from '@platform/main/path-key';
import type { ProviderId } from '@platform/shared/provider';
import { codeOf, numbersIn, withoutRepeated } from '@tool/shared/scenario';
import { takesFiles, type AiChoice, type GenerateOptions, type JobReport, type Project, type ProposedFile, type Suite, type Target, type ToolEvent } from '@tool/shared/suite';
import { readFiles, readScenarios } from './ai/answers';
import { filesContext, targetContext, type Context } from './ai/context';
import { automatePrompt, scenariosPrompt } from './ai/prompts';
import { request, UselessAnswer } from './ai/request';
import { Jobs } from './jobs';
import { checkNewPath, currentContent, readProjectFile, writeProposed } from './project/files';
import { detectFramework, exampleTests } from './project/framework';
import { checkReferences } from './project/references';
import { byScenario } from './run/reports';
import { fillCommand, reportFolder, runTests } from './run/runner';
import type { Store } from './store';

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;
/** Examples show a style, so a few are enough. */
const EXAMPLES = 2;
const EXAMPLES_BUDGET = 24_000;
const PREVIOUS_BUDGET = 60_000;
/** How often the page hears about an output that may never stop growing. */
const OUTPUT_EVERY = 100;

interface Services {
  store: Store;
  providers: Record<ProviderId, AgentProvider>;
  broadcast: (event: ToolEvent) => void;
}

/** What the tool does, without the windows and the questions around it. */
export class Service {
  readonly jobs: Jobs;

  constructor(private readonly services: Services) {
    this.jobs = new Jobs(services.broadcast, (error) => ({ tone: 'error', text: error instanceof Error ? error.message : String(error), answer: error instanceof UselessAnswer ? error.answer : null }));
  }

  async project(path: string): Promise<Project> {
    const { store } = this.services;
    store.touchProject(path);
    const style = await detectFramework(path);
    return { path, framework: style && { id: style.id, name: style.name, command: style.command }, command: store.commandOf(path), suites: store.suitesOf(path), coverage: store.coverage(path) };
  }

  async suite(id: number): Promise<Suite> {
    const { store } = this.services;
    const suite = store.suite(id);
    const scenarios = store.scenarios(id);
    const references = await checkReferences(suite.project, suite.target.kind === 'description' ? suite.target.text : null, scenarios.flatMap((scenario) => scenario.references));
    let next = 0;
    return {
      ...suite,
      scenarios: scenarios.map((scenario) => ({ ...scenario, references: references.slice(next, (next += scenario.references.length)) })),
      runs: store.runs(id),
    };
  }

  createSuite(project: string, title: string, target: Target): number {
    this.services.store.touchProject(project);
    return this.services.store.createSuite(project, title, target);
  }

  async deleteSuite(id: number): Promise<void> {
    await this.jobs.stop(id);
    this.jobs.forget(id);
    this.services.store.deleteSuite(id);
  }

  /** Adds scenarios to the suite. The ones that are there do not change, whatever happens. */
  generate(id: number, ai: AiChoice, options: GenerateOptions): void {
    const { store, providers } = this.services;
    const { project, target } = store.suite(id);
    this.jobs.start(id, 'generate', 'Lendo o projeto', async ({ signal, say }) => {
      const context = await targetContext(project, target);
      if (target.kind !== 'description' && !context.text.trim()) throw new Error('Nenhum dos arquivos escolhidos pôde ser lido.');
      signal.throwIfAborted();
      say('Esperando a IA');
      const { value, problems } = await request({
        provider: providers[ai.provider],
        ai,
        cwd: project,
        prompt: scenariosPrompt(target, context.text, store.scenarios(id), options),
        read: readScenarios,
        signal,
        onText: (text) => {
          const count = text.match(/"titulo"\s*:/g)?.length ?? 0;
          say(count ? `Escrevendo o ${count}º cenário` : 'A IA está lendo o projeto');
        },
        onRepair: () => say('A resposta veio fora do formato. Pedindo a correção'),
      });
      signal.throwIfAborted();
      // Read again: the user may have added some in the meantime.
      const fresh = withoutRepeated(value, store.scenarios(id));
      store.addScenarios(id, fresh, 'ai');
      const repeated = value.length - fresh.length;
      return this.report([
        fresh.length ? (fresh.length === 1 ? '1 cenário novo.' : `${fresh.length} cenários novos.`) : 'A IA não encontrou outros cenários.',
        repeated && `${plural(repeated, 'repetido ficou', 'repetidos ficaram')} de fora.`,
        problems.length && `${plural(problems.length, 'veio incompleto e foi descartado', 'vieram incompletos e foram descartados')}.`,
        ...leftOut(context),
      ]);
    });
  }

  /** Asks for the tests of these scenarios. Writes nothing. */
  automate(id: number, ai: AiChoice, chosen: number[], wish: string): void {
    const { store, providers } = this.services;
    const { project, target } = store.suite(id);
    const scenarios = store.scenarios(id).filter((scenario) => chosen.includes(scenario.id));
    if (!scenarios.length) throw new Error('Escolha pelo menos um cenário.');
    this.jobs.start(id, 'automate', 'Lendo o projeto', async ({ signal, say }) => {
      const cited = [...new Set(scenarios.flatMap(({ references }) => references.flatMap(({ file }) => file ?? [])))];
      // For a description, what the scenarios point to is all that is known of the code.
      const [style, context, code] = await Promise.all([detectFramework(project), targetContext(project, target, false), target.kind === 'description' ? filesContext(project, cited, PREVIOUS_BUDGET, false) : null]);
      const written = [...new Set(store.scenarios(id).flatMap(({ tests }) => tests))];
      const near = target.kind === 'description' ? cited : target.files;
      const examples = (await exampleTests(project, near, EXAMPLES + written.length)).filter((file) => !written.includes(file)).slice(0, EXAMPLES);
      const [shown, previous] = await Promise.all([filesContext(project, examples, EXAMPLES_BUDGET, false), filesContext(project, written, PREVIOUS_BUDGET, false)]);
      signal.throwIfAborted();
      say('Esperando a IA');
      const { value, problems } = await request({
        provider: providers[ai.provider],
        ai,
        cwd: project,
        prompt: automatePrompt({ scenarios, style, target: [context.text, code?.text].filter(Boolean).join('\n\n'), examples: shown.text, previous: previous.text, request: wish }),
        read: readFiles,
        signal,
        onText: (text) => say(text.includes('"conteudo"') ? 'A IA está escrevendo os testes' : 'A IA está lendo o projeto'),
        onRepair: () => say('A resposta veio fora do formato. Pedindo a correção'),
      });
      signal.throwIfAborted();
      // New files end their lines as the tests of the project do.
      const crlf = examples[0] ? (await readProjectFile(project, examples[0]).catch(() => '')).includes('\r\n') : false;
      const files = uniquePaths(value.files).map((file) => compare(project, crlf ? { ...file, content: toCrlf(file.content) } : file));
      if (!files.length) return this.report([`A IA não propôs nenhum teste. ${value.notes}`.trim()]);
      store.setProposal(id, { files, numbers: scenarios.map(({ number }) => number), notes: value.notes });
      return this.report([problems.length && `${plural(problems.length, 'arquivo veio incompleto e foi descartado', 'arquivos vieram incompletos e foram descartados')}.`, ...leftOut(context)]);
    });
  }

  editProposal(id: number, path: string, content: string): void {
    this.changeProposal(id, (file) => (file.path === path ? { ...file, content } : file));
  }

  /** Compares with what is on the disk now. */
  refreshProposal(id: number): void {
    const { project } = this.services.store.suite(id);
    this.changeProposal(id, (file) => compare(project, file));
  }

  discardProposal(id: number): void {
    this.jobs.requireIdle(id);
    this.services.store.setProposal(id, null);
  }

  /** One file at a time. When one cannot be written, the others before it stay, and it stays in the proposal. */
  writeProposal(id: number, paths: string[]): string[] {
    this.jobs.requireIdle(id);
    const { store } = this.services;
    const { project, proposal } = store.suite(id);
    if (!proposal) throw new Error('Não há mais testes para gravar.');
    const chosen = proposal.files.filter((file) => paths.includes(file.path));
    const blocked = chosen.find(({ problem }) => problem);
    if (blocked) throw new Error(`${blocked.path}: ${blocked.problem}`);
    const written: string[] = [];
    try {
      for (const { path, original, content } of chosen) {
        writeProposed(project, path, original, content);
        written.push(path);
        store.addTests(id, path, numbersIn(content));
      }
    } catch (error) {
      const before = written.length ? ` Antes disso, ${written.length === 1 ? 'foi gravado' : 'foram gravados'}: ${written.join(', ')}.` : '';
      throw new Error(`${(error as Error).message}${before}`);
    } finally {
      const left = proposal.files.filter(({ path }) => !written.includes(path));
      store.setProposal(id, left.length ? { ...proposal, files: left } : null);
    }
    return written;
  }

  /** The command that would really run now, and where it would leave its reports. */
  prepareRun(id: number, command: string, onlySuite: boolean): { command: string; folder: string } {
    this.jobs.requireIdle(id);
    if (onlySuite && !takesFiles(command)) throw new Error('Este comando sempre roda todos os testes do projeto.');
    const folder = reportFolder();
    const files = onlySuite ? [...new Set(this.services.store.scenarios(id).flatMap(({ tests }) => tests))] : [];
    return { command: fillCommand(command, files, folder), folder };
  }

  run(id: number, command: string, folder: string): void {
    const { store, broadcast } = this.services;
    const { project } = store.suite(id);
    this.jobs.start(id, 'run', 'Rodando os testes', async ({ signal }) => {
      const at = Date.now();
      let waiting = '';
      const flush = () => {
        if (waiting) broadcast({ type: 'test-generator:output', suite: id, text: waiting });
        waiting = '';
      };
      const timer = setInterval(flush, OUTPUT_EVERY);
      try {
        const outcome = await runTests({ cwd: project, command, folder, signal, onOutput: (text) => (waiting = (waiting + text).slice(-200_000)) });
        store.addRun(id, { at, command, ...outcome });
        const results = byScenario(outcome.tests ?? []);
        store.setResults(project, results, at);
        if (signal.aborted) return this.report(['Interrompido. O comando e tudo o que ele abriu foram encerrados.']);
        const without = store.scenarios(id).filter(({ tests, number }) => tests.length && !results.has(number));
        return this.report([
          !outcome.tests && 'O comando não deixou um relatório, então o resultado de cada cenário não é conhecido.',
          outcome.tests && without.length > 0 && `Sem resultado nesta execução: ${without.map(({ number }) => codeOf(number)).join(', ')}.`,
        ]);
      } finally {
        clearInterval(timer);
        flush();
      }
    });
  }

  private changeProposal(id: number, change: (file: ProposedFile) => ProposedFile): void {
    this.jobs.requireIdle(id);
    const { proposal } = this.services.store.suite(id);
    if (!proposal) throw new Error('Não há mais testes para gravar.');
    this.services.store.setProposal(id, { ...proposal, files: proposal.files.map(change) });
  }

  private report(parts: (string | false | 0 | null)[]): JobReport | null {
    const text = parts.filter(Boolean).join(' ');
    return text ? { tone: 'info', text, answer: null } : null;
  }
}

const toCrlf = (text: string) => text.replace(/\r?\n/g, '\r\n');

const leftOut = ({ partial, unread }: Context) => [
  partial.length > 0 && `Grande demais para ir por inteiro: ${partial.join(', ')}.`,
  unread.length > 0 && `Não foi possível ler: ${unread.join(', ')}.`,
];

/** The same file twice, by the rules of this system. The last one is what the AI meant. */
function uniquePaths<T extends { path: string }>(files: T[]): T[] {
  return [...new Map(files.map((file) => [pathKey(file.path.trim().replaceAll('\\', '/')), file])).values()];
}

/** What would change on the disk, or why it cannot be written. */
function compare(project: string, { path, content }: { path: string; content: string }): ProposedFile {
  const checked = checkNewPath(path);
  if ('problem' in checked) return { path, original: null, content, problem: checked.problem };
  try {
    const original = currentContent(project, checked.path);
    // An existing file keeps its line endings.
    const same = original === null ? content : original.includes('\r\n') ? toCrlf(content) : content.replaceAll('\r\n', '\n');
    return { path: checked.path, original, content: same, problem: null };
  } catch (error) {
    return { path: checked.path, original: null, content, problem: (error as Error).message };
  }
}
