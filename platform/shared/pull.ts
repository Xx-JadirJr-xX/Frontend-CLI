/** Where the change comes from: a pull request of GitHub, or a branch of a repository on this computer. */
export type PullSource = { kind: 'github'; repo: string; number: number } | { kind: 'local'; path: string; base: string; head: string };

/** `https://github.com/owner/name/pull/123` or `owner/name#123`. null when it is neither. */
export function parsePull(text: string): { repo: string; number: number } | null {
  const found = /^(?:https?:\/\/)?(?:www\.)?github\.com\/([\w.-]+\/[\w.-]+)\/pull\/(\d{1,9})(?:[/?#].*)?$/i.exec(text.trim()) ?? /^([\w.-]+\/[\w.-]+)#(\d{1,9})$/.exec(text.trim());
  return found && !/(^|\/)[.-]/.test(found[1]!) ? { repo: found[1]!, number: Number(found[2]) } : null;
}

/** One that waits for someone, in a repository of GitHub. */
export interface OpenPull {
  number: number;
  title: string;
  branch: string;
  additions: number;
  deletions: number;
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
  /** From a copy of the repository that belongs to someone else. */
  fork?: boolean;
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
  /** The AI that found it, and the one that checked it. */
  by?: string;
  checkedBy?: string;
}

export interface Understanding {
  summary: string;
  impact: 'none' | 'low' | 'high';
  behaviors: string[];
  screens: string[];
  risks: string[];
}

export const nameOfSource = (source: PullSource) => (source.kind === 'github' ? `${source.repo}#${source.number}` : `${source.path.split(/[\\/]/).filter(Boolean).at(-1)}: ${source.head}`);

/** What was found in the code, the worst first, without what was refuted. */
export function relevant(findings: CodeFinding[]): CodeFinding[] {
  const order = Object.keys(CODE_SEVERITIES);
  return findings.filter(({ status }) => status !== 'refuted').sort((a, b) => order.indexOf(a.severity) - order.indexOf(b.severity));
}

export type StageStatus = 'waiting' | 'running' | 'done' | 'failed' | 'skipped';
export interface Stage {
  status: StageStatus;
  detail: string;
}

/** What GitHub says of a check that did not pass. */
export const FAILED_CHECKS = ['FAILURE', 'ERROR', 'TIMED_OUT', 'CANCELLED', 'ACTION_REQUIRED', 'STARTUP_FAILURE'];

export type PullVerdict = 'approve' | 'comments' | 'reject' | 'inconclusive';
export const PULL_VERDICTS: Record<PullVerdict, string> = { approve: 'Aprovar', comments: 'Aprovar com ressalvas', reject: 'Reprovar', inconclusive: 'Inconclusivo' };
