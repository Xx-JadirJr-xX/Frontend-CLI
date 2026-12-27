import { CODE_SEVERITIES, FAILED_CHECKS, type CodeFinding, type PullInfo, type PullSource, type PullVerdict, type Stage, type Understanding } from '@platform/shared/pull';
import type { Verdict } from './coverage';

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
