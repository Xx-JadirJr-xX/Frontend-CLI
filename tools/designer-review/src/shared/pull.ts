import type { Verdict } from './coverage';

/** Where the change comes from: a pull request of GitHub, or a branch of a repository on this computer. */
export type PullSource = { kind: 'github'; repo: string; number: number } | { kind: 'local'; path: string; base: string; head: string };

/** `https://github.com/owner/name/pull/123` or `owner/name#123`. null when it is neither. */
export function parsePull(text: string): { repo: string; number: number } | null {
  const found = /^(?:https?:\/\/)?(?:www\.)?github\.com\/([\w.-]+\/[\w.-]+)\/pull\/(\d{1,9})(?:[/?#].*)?$/i.exec(text.trim()) ?? /^([\w.-]+\/[\w.-]+)#(\d{1,9})$/.exec(text.trim());
  return found && !/(^|\/)[.-]/.test(found[1]!) ? { repo: found[1]!, number: Number(found[2]) } : null;
}

export interface PullInfo {
  title: string;
  body: string;
  author: string;
  baseRef: string;
  headRef: string;
  /** Where the branch began, and not where its base is now. */
  baseSha: string;
  headSha: string;
  additions: number;
  deletions: number;
  files: string[];
  /** What GitHub checked by itself. */
  checks: { name: string; state: string }[];
}

export type CodeSeverity = 'critical' | 'high' | 'medium' | 'low';
export const CODE_SEVERITIES: Record<CodeSeverity, string> = { critical: 'Crítica', high: 'Alta', medium: 'Média', low: 'Baixa' };

/** What a second session, that did not find it, says of a finding. */
export type FindingStatus = 'pending' | 'confirmed' | 'refuted' | 'uncertain';
export const FINDING_STATUS: Record<FindingStatus, string> = { pending: 'Não conferido', confirmed: 'Confirmado', refuted: 'Refutado', uncertain: 'Incerto' };

export interface CodeFinding {
  id: string;
  /** The names of the lenses that saw it. */
  lens: string;
  severity: CodeSeverity;
  title: string;
  file: string;
  /** 0 when it is not about one place. */
  line: number;
  scenario: string;
  evidence: string;
  fix: string;
  status: FindingStatus;
  /** Why the second session said so. */
  note: string;
}

export interface Understanding {
  summary: string;
  impact: 'none' | 'low' | 'high';
  behaviors: string[];
  screens: string[];
  risks: string[];
}

/** One screen of the prototype, as it was when this pull request was reviewed. */
export interface VisualScreen {
  title: string;
  verdict: Verdict;
  why: string;
  /** What is different, but for what was ignored or the AI took for content or noise. */
  defects: number;
}

export type StageId = 'collect' | 'understand' | 'code' | 'verify' | 'visual';
export const STAGES: Record<StageId, string> = { collect: 'Leitura da PR', understand: 'Entendimento', code: 'Revisão do código', verify: 'Conferência dos achados', visual: 'Revisão visual' };
export type StageStatus = 'waiting' | 'running' | 'done' | 'failed' | 'skipped';
export interface Stage {
  status: StageStatus;
  detail: string;
}

export interface Pull {
  id: string;
  source: PullSource;
  /** The review of the prototype that shows how the application looks. */
  projectId: string | null;
  info: PullInfo | null;
  /** null until it is reviewed for the first time. */
  startedAt: number | null;
  /** null while it goes on. */
  endedAt: number | null;
  stages: Record<StageId, Stage>;
  understanding: Understanding | null;
  findings: CodeFinding[];
  visual: { runId: string; name: string; screens: VisualScreen[] } | null;
  /** What was not covered. None of it lets the pull request be approved. */
  gaps: string[];
  /** Who reviewed it. */
  by: string[];
  createdAt: number;
  updatedAt: number;
}

export const nameOfSource = (source: PullSource) => (source.kind === 'github' ? `${source.repo}#${source.number}` : `${source.path.split(/[\\/]/).filter(Boolean).at(-1)}: ${source.head}`);

export type PullVerdict = 'approve' | 'comments' | 'reject' | 'inconclusive';
export const PULL_VERDICTS: Record<PullVerdict, string> = { approve: 'Aprovar', comments: 'Aprovar com ressalvas', reject: 'Reprovar', inconclusive: 'Inconclusivo' };

const FAILED_CHECKS = ['FAILURE', 'ERROR', 'TIMED_OUT', 'CANCELLED', 'ACTION_REQUIRED', 'STARTUP_FAILURE'];
const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

/**
 * What to do with the pull request, by rules and never by an AI. null while it is not over. What was not
 * covered never becomes an approval.
 */
export function decide({ startedAt, endedAt, info, understanding, findings, visual, stages, gaps, projectId }: Pull): { verdict: PullVerdict; reasons: string[] } | null {
  if (!startedAt || !endedAt) return null;
  const block: string[] = [];
  const warn: string[] = [];
  const unknown = [...gaps];
  const isGrave = ({ severity }: CodeFinding) => severity === 'critical' || severity === 'high';
  for (const finding of findings) {
    const told = `${finding.id}, ${CODE_SEVERITIES[finding.severity].toLowerCase()}: ${finding.title}`;
    if (finding.status === 'confirmed' && isGrave(finding)) block.push(told);
    else if (finding.status === 'confirmed' && finding.severity === 'medium') warn.push(told);
    else if ((finding.status === 'uncertain' || finding.status === 'pending') && isGrave(finding)) unknown.push(`${finding.id}: achado grave sem confirmação. ${finding.title}`);
  }
  const failed = info?.checks.filter(({ state }) => FAILED_CHECKS.includes(state)) ?? [];
  if (failed.length) warn.push(`No GitHub, ${plural(failed.length, 'verificação não passou', 'verificações não passaram')}: ${failed.slice(0, 5).map(({ name }) => name).join(', ')}.`);
  for (const [id, { status, detail }] of Object.entries(stages) as [StageId, Stage][]) if (status === 'failed') unknown.push(`${STAGES[id]} falhou. ${detail}`);
  for (const { title, verdict, why, defects } of visual?.screens ?? []) {
    if (verdict === 'missing') warn.push(`Tela “${title}”: não implementada.`);
    else if (verdict === 'unverified') unknown.push(`Tela “${title}”: não verificada. ${why}`);
    else if (defects) warn.push(`Tela “${title}”: ${plural(defects, 'diferença', 'diferenças')} do protótipo.`);
  }
  if (projectId && !visual && stages.visual.status !== 'failed') unknown.push('O visual não foi revisado.');
  if (!projectId && understanding && understanding.impact !== 'none') unknown.push('A PR muda a interface, e o visual não foi revisado: nenhuma revisão com protótipo está ligada a ela.');
  const rest = warn.length ? [`Há mais ${plural(warn.length, 'ponto de menor gravidade', 'pontos de menor gravidade')}.`] : [];
  // The ones that reject go first, and what was not covered is still told.
  if (block.length) return { verdict: 'reject', reasons: [...block, ...rest, ...(unknown.length ? [`${plural(unknown.length, 'ponto não foi coberto', 'pontos não foram cobertos')}: ${unknown.join(' ')}`] : [])] };
  if (unknown.length) return { verdict: 'inconclusive', reasons: [...unknown, ...rest] };
  if (warn.length) return { verdict: 'comments', reasons: warn };
  return { verdict: 'approve', reasons: [visual ? 'Nenhum achado relevante no código, e o visual segue o protótipo.' : 'Nenhum achado relevante no código, e a PR não muda a interface.'] };
}

/** What was found in the code, the worst first, without what was refuted. */
export function relevant(findings: CodeFinding[]): CodeFinding[] {
  const order = Object.keys(CODE_SEVERITIES);
  return findings.filter(({ status }) => status !== 'refuted').sort((a, b) => order.indexOf(a.severity) - order.indexOf(b.severity));
}
