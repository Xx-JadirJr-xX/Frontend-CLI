import type { CodeFinding } from '@platform/shared/pull';
import { STAGES, type CommandRun, type DesignCheck, type Review, type Scenario } from '@tool/shared/review';

export const finding = (change: Partial<CodeFinding> = {}): CodeFinding => ({ id: 'A01', lens: 'Lógica', severity: 'high', title: 'Soma errada', file: 'a.txt', line: 1, scenario: '', evidence: '', fix: '', status: 'confirmed', note: '', ...change });
export const scenario = (change: Partial<Scenario> = {}): Scenario => ({ id: 'C01', title: 'Abre', category: 'smoke', priority: 'high', kind: 'ui', before: '', steps: [{ text: 'Abrir', status: 'passed', note: '' }], expected: 'abre', why: '', status: 'passed', observed: '', problems: [], pictures: ['c01-01-tela.png'], by: 'Codex', ...change });
export const designCheck = (change: Partial<DesignCheck> = {}): DesignCheck => ({ area: 'visual', criterion: 'Nada cortado', status: 'ok', severity: 'low', note: '', fix: '', pictures: [], ...change });
export const run = (change: Partial<CommandRun> = {}): CommandRun => ({ name: 'build', command: 'x', ok: true, code: 0, seconds: 1, log: 'build.log', ...change });
export const review = (change: Partial<Review> = {}): Review => ({
  id: 'r',
  source: { kind: 'github', repo: 'ana/loja', number: 7 },
  info: { title: 'Muda a', body: '', author: 'ana', baseRef: 'main', headRef: 'mudanca', baseSha: 'a', headSha: 'b', additions: 1, deletions: 1, files: ['a.txt'], checks: [] },
  startedAt: 1,
  endedAt: 2,
  stages: Object.fromEntries(Object.keys(STAGES).map((id) => [id, { status: 'done', detail: '' }])) as Review['stages'],
  understanding: { summary: 'Muda a.', impact: 'high', behaviors: [], screens: [], risks: [] },
  findings: [],
  scenarios: [scenario()],
  design: [],
  runs: [],
  asking: null,
  gaps: [],
  notes: [],
  by: ['Codex'],
  updatedAt: 2,
  ...change,
});
