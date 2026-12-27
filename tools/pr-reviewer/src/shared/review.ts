import { CODE_SEVERITIES, FAILED_CHECKS, type CodeFinding, type CodeSeverity, type PullInfo, type PullSource, type PullVerdict, type Stage, type Understanding } from '@platform/shared/pull';

export type StageId = 'collect' | 'understand' | 'code' | 'verify' | 'scenarios' | 'build' | 'execute' | 'design';
export const STAGES: Record<StageId, string> = {
  collect: 'Leitura da PR',
  understand: 'Entendimento',
  code: 'Revisão do código',
  verify: 'Conferência dos achados',
  scenarios: 'Criação dos cenários',
  build: 'Compilação e testes',
  execute: 'Execução dos cenários',
  design: 'Visual, uso e acessibilidade',
};

/** What happened with a scenario, or with one step of it. */
export type Outcome = 'waiting' | 'running' | 'passed' | 'failed' | 'blocked' | 'untested';
export const OUTCOMES: Record<Outcome, string> = { waiting: 'Esperando', running: 'Em andamento', passed: 'Passou', failed: 'Falhou', blocked: 'Bloqueado', untested: 'Não testado' };

export type Category = 'smoke' | 'function' | 'error' | 'edge' | 'data' | 'regression' | 'interface';
export const CATEGORIES: Record<Category, string> = { smoke: 'Fumaça', function: 'Funcional', error: 'Erro', edge: 'Borda', data: 'Dados', regression: 'Regressão', interface: 'Interface' };

export interface ScenarioStep {
  text: string;
  status: Outcome;
  note: string;
}
export interface Problem {
  title: string;
  severity: CodeSeverity;
  text: string;
}
export interface Scenario {
  id: string;
  title: string;
  category: Category;
  priority: CodeSeverity;
  /** `ui` is done in the application. `tests` is looked up in the log of the tests of the project. */
  kind: 'ui' | 'tests';
  /** What has to exist before it. */
  before: string;
  steps: ScenarioStep[];
  expected: string;
  why: string;
  status: Outcome;
  observed: string;
  problems: Problem[];
  /** The names of the pictures that prove it. */
  pictures: string[];
  /** The AI that did it. */
  by: string;
}

export type DesignArea = 'visual' | 'ux' | 'accessibility';
export const AREAS: Record<DesignArea, string> = { visual: 'Visual', ux: 'Uso', accessibility: 'Acessibilidade' };
export type DesignStatus = 'ok' | 'problem' | 'unverified';
export const DESIGN_STATUS: Record<DesignStatus, string> = { ok: 'Certo', problem: 'Problema', unverified: 'Não verificado' };
export interface DesignCheck {
  area: DesignArea;
  criterion: string;
  status: DesignStatus;
  severity: CodeSeverity;
  note: string;
  fix: string;
  pictures: string[];
}

/** What runs the code of the pull request. The user approves it every time. */
export interface Commands {
  /** Inside of the repository. */
  folder: string;
  install: string;
  build: string;
  test: string;
  /** Opens the application. */
  run: string;
  notes: string;
}
export const NO_COMMANDS: Commands = { folder: '.', install: '', build: '', test: '', run: '', notes: '' };
/** In `run`, becomes the folder that only one scenario uses. */
export const DATA_MARK = '{dados}';

export type CommandName = 'install' | 'build' | 'test';
export const COMMANDS: Record<CommandName, string> = { install: 'Preparação', build: 'Compilação', test: 'Testes' };
export interface CommandRun {
  name: CommandName;
  command: string;
  ok: boolean;
  /** null when it took too long. */
  code: number | null;
  seconds: number;
  log: string;
}

export interface Review {
  id: string;
  source: PullSource;
  info: PullInfo | null;
  startedAt: number;
  /** null while it goes on. */
  endedAt: number | null;
  stages: Record<StageId, Stage>;
  understanding: Understanding | null;
  findings: CodeFinding[];
  scenarios: Scenario[];
  design: DesignCheck[];
  runs: CommandRun[];
  /** The commands that wait for the user. `saved` when they are the ones approved the last time. */
  asking: { commands: Commands; saved: boolean } | null;
  /** What was not covered. None of it lets the pull request be approved. */
  gaps: string[];
  /** What the user should know, and that decides nothing. */
  notes: string[];
  /** The AIs that answered. */
  by: string[];
  updatedAt: number;
}

const ORDER = Object.keys(CODE_SEVERITIES) as CodeSeverity[];
const atLeast = (severity: CodeSeverity, least: CodeSeverity) => ORDER.indexOf(severity) <= ORDER.indexOf(least);

/** Lowers a "passed" that has no proof. It never raises a result. */
export function gate(scenario: Scenario, testsPassed: boolean): Scenario {
  if (scenario.status !== 'passed') return scenario;
  const { steps, kind, pictures } = scenario;
  const lower = (status: Outcome, why: string): Scenario => ({ ...scenario, status, observed: `A IA disse que passou, mas ${why}. ${scenario.observed}`.trim() });
  if (steps.some(({ status }) => status === 'failed')) return lower('failed', 'um passo falhou');
  if (kind === 'tests') return testsPassed ? scenario : lower('untested', 'os testes do projeto não rodaram com sucesso');
  if (!pictures.length) return lower('untested', 'não há imagem que comprove');
  if (steps.some(({ status }) => status !== 'passed')) return lower('untested', 'nem todos os passos foram feitos');
  return scenario;
}

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

/**
 * What to do with the pull request, by rules and never by an AI. null while it is not over. What was not
 * covered never becomes an approval.
 */
export function decide({ endedAt, info, findings, scenarios, design, stages, runs, gaps }: Review): { verdict: PullVerdict; reasons: string[] } | null {
  if (!endedAt) return null;
  const block: string[] = [];
  const warn: string[] = [];
  const unknown: string[] = [...gaps];

  const checks = info?.checks ?? [];
  const failed = checks.filter(({ state }) => FAILED_CHECKS.includes(state.toUpperCase()));
  if (failed.length) warn.push(`${plural(failed.length, 'verificação do GitHub falhou', 'verificações do GitHub falharam')}: ${failed.map(({ name }) => name).join(', ')}.`);
  // When GitHub could compile it and this computer could not, what is missing is probably here.
  const passes = checks.some(({ state }) => state === 'SUCCESS') && checks.every(({ state }) => ['SUCCESS', 'NEUTRAL', 'SKIPPED'].includes(state));
  for (const { name, ok, code } of runs) {
    if (ok) continue;
    const text = `${COMMANDS[name]}: ${code === null ? 'o comando passou do tempo' : `o comando falhou com o código ${code}`}`;
    if (name === 'test') warn.push(`${text}.`);
    else if (passes) unknown.push(`${text}, mas as verificações do GitHub passaram. Confira os comandos e o registro.`);
    else block.push(`${text}.`);
  }
  for (const { id, title, severity, status } of findings) {
    const text = `${id} (${CODE_SEVERITIES[severity].toLowerCase()}): ${title}`;
    if (status === 'confirmed' && atLeast(severity, 'high')) block.push(text);
    else if (status === 'confirmed' && severity === 'medium') warn.push(text);
    else if ((status === 'uncertain' || status === 'pending') && atLeast(severity, 'high')) unknown.push(`${text}. Ninguém confirmou.`);
  }
  for (const { id, title, priority, status, problems } of scenarios) {
    const matters = atLeast(priority, 'high');
    if (status === 'failed') (matters ? block : warn).push(`${id} falhou: ${title}`);
    else if (status !== 'passed' && matters) unknown.push(`${id} não foi comprovado: ${title}`);
    if (status !== 'failed') warn.push(...problems.filter(({ severity }) => atLeast(severity, 'medium')).map((problem) => `${id}: ${problem.title}`));
  }
  for (const { area, criterion, status, severity } of design) if (status === 'problem' && atLeast(severity, 'medium')) (severity === 'critical' ? block : warn).push(`${AREAS[area]}: ${criterion}`);
  // What did not compile is already told by its command.
  for (const id of Object.keys(STAGES) as StageId[]) if (stages[id].status === 'failed' && !(id === 'build' && runs.some(({ ok }) => !ok))) unknown.push(`${STAGES[id]}: falhou. ${stages[id].detail}`.trim());
  if (!scenarios.length) unknown.push('Nenhum cenário de teste foi criado.');

  const left = (list: string[], one: string, many: string) => (list.length ? [`${plural(list.length, one, many)}: ${list[0]}${list.length > 1 ? ', entre outros' : ''}`] : []);
  const less = left(warn, 'ponto de menor gravidade', 'pontos de menor gravidade');
  if (block.length) return { verdict: 'reject', reasons: [...block, ...left(unknown, 'ponto não foi coberto', 'pontos não foram cobertos'), ...less] };
  if (unknown.length) return { verdict: 'inconclusive', reasons: [...unknown, ...less] };
  if (warn.length) return { verdict: 'comments', reasons: warn };
  return { verdict: 'approve', reasons: ['Os cenários que importam passaram, e nenhum achado relevante foi confirmado.'] };
}
