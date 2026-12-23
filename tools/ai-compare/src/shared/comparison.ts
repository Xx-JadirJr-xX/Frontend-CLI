import { PROVIDERS, type ProviderId } from '@platform/shared/provider';
import type { Attachment } from '@platform/shared/session';

export const PARTICIPANTS = { min: 2, max: 6 };
export const MAX_CRITERIA = 8;
export const MAX_PROMPT = 200_000;

/** What a request is about, chosen by the user. The scoreboard is separated by it. */
export const KINDS = { code: 'Código', review: 'Revisão', explain: 'Explicação', writing: 'Escrita', planning: 'Planejamento', other: 'Outro' } as const;
export type Kind = keyof typeof KINDS;
export const KIND_IDS = Object.keys(KINDS) as Kind[];

export const DEFAULT_CRITERIA = ['Correção', 'Atende ao pedido', 'Clareza'];

export interface Participant {
  provider: ProviderId;
  /** null only when the list of models could not be read. The CLI then uses its own default. */
  model: string | null;
  /** The name of the model at the time. The same id can mean another model later. */
  modelName: string;
  effort: string | null;
}

export type AnswerStatus = 'running' | 'done' | 'failed' | 'stopped';

export interface Spent {
  input: number;
  cached: number;
  output: number;
  /** An estimate of the CLI, which only Claude's gives. */
  costUsd: number | null;
}

/** All there is to know of an answer, except what it says. */
export interface AnswerFacts extends Participant {
  id: string;
  status: AnswerStatus;
  /** Why it failed. The text may still have the beginning of the answer. */
  error: string | null;
  /** null unless the answer came to its end. */
  spent: Spent | null;
  /** Milliseconds, and those until the first word. */
  took: number | null;
  firstWord: number | null;
  /** Only while it is running, to count the time on the screen. Not kept. */
  startedAt?: number;
}

export interface Answer extends AnswerFacts {
  text: string;
}

export interface Judgement extends Participant {
  id: string;
  at: number;
  criteria: string[];
  /** The answers in the order the judge saw them: the first was A. */
  order: string[];
  /** For each answer, one mark from 0 to 10 for each criterion. */
  marks: Record<string, number[]>;
  /** null when it called a tie. */
  best: string | null;
  reason: string;
  spent: Spent | null;
  took: number;
}

export const TIE = 'tie';

export interface Verdict {
  /** An answer, `TIE`, or null while the user has not decided. */
  winner: string | null;
  note: string;
}

export interface Comparison {
  id: string;
  createdAt: number;
  prompt: string;
  kind: Kind;
  attachments: Attachment[];
  answers: Answer[];
  verdict: Verdict;
  judgements: Judgement[];
}

/** A line of the history, and all that the scoreboard counts. */
export interface Summary {
  id: string;
  createdAt: number;
  title: string;
  kind: Kind;
  winner: string | null;
  /** What the last judge chose. undefined when none has. */
  judged?: string | null;
  answers: AnswerFacts[];
}

export interface NewComparison {
  prompt: string;
  kind: Kind;
  attachments: string[];
  participants: Participant[];
}

export interface JudgeRequest extends Participant {
  criteria: string[];
}

/** What is being prepared, kept while the user writes. `attachments` are ids on the way in and whole on the way out. */
export interface Draft<A = Attachment> {
  prompt: string;
  kind: Kind;
  attachments: A[];
  participants: Participant[];
  /** For the judge. */
  criteria: string[];
}

/** What is running now. Only one thing at a time. */
export interface Work {
  comparison: string;
  what: 'answers' | 'judge';
}

const EFFORTS: Record<string, string> = { low: 'Leve', medium: 'Médio', high: 'Alto', xhigh: 'Muito alto', max: 'Máximo', ultra: 'Ultra' };
export const effortName = (effort: string | null): string => (effort ? (EFFORTS[effort] ?? effort) : 'Padrão');

export const describe = ({ provider, modelName, effort }: Participant): string => `${PROVIDERS[provider].name} · ${modelName} · ${effortName(effort)}`;

export const sameParticipant = (a: Participant, b: Participant): boolean => a.provider === b.provider && a.model === b.model && a.effort === b.effort;

export function titleOf(prompt: string): string {
  const line = prompt.split('\n').find((text) => text.trim())?.trim() ?? '';
  return line.length > 120 ? `${line.slice(0, 119)}…` : line || 'Sem texto';
}

export const STATUS_NAMES: Record<AnswerStatus, string> = { running: 'Respondendo', done: 'Concluída', failed: 'Falhou', stopped: 'Parada' };

/** Only once nobody is still answering: whoever finished later would have lost without being read. */
export const isJudgeable = ({ answers }: { answers: AnswerFacts[] }): boolean => answers.every(({ status }) => status !== 'running') && answers.filter(({ status }) => status === 'done').length >= 2;

/** How many questions go to each account, before any is made. */
export function questionsByAccount(participants: Participant[]): { provider: ProviderId; count: number }[] {
  const counts = new Map<ProviderId, number>();
  for (const { provider } of participants) counts.set(provider, (counts.get(provider) ?? 0) + 1);
  return [...counts].map(([provider, count]) => ({ provider, count }));
}
