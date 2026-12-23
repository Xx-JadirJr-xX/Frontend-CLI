import type { Attachment } from '@platform/shared/session';
import type { Answer, Comparison, Draft, JudgeRequest, Kind, NewComparison, Summary, Verdict, Work } from './comparison';

/** What the interface can ask the main process to do, besides what the platform offers. */
export interface AiCompareApi {
  /** The latest ones first. */
  listComparisons(): Promise<Summary[]>;
  /** Ids of those with this text in the request, the answers or the note. */
  searchComparisons(text: string): Promise<string[]>;
  getComparison(id: string): Promise<Comparison>;
  deleteComparison(id: string): Promise<void>;
  /** Asks everyone at once. Returns as soon as the questions are on their way. */
  startComparison(comparison: NewComparison): Promise<Comparison>;
  /** One answer, or all of what is running. */
  stop(answer: string | null): Promise<void>;
  /** Asks again whoever failed or was stopped, before the comparison is judged. */
  retryAnswer(comparison: string, answer: string): Promise<void>;
  setKind(comparison: string, kind: Kind): Promise<void>;
  setVerdict(comparison: string, verdict: Verdict): Promise<void>;
  /** Resolves when the judge is done. */
  judge(comparison: string, request: JudgeRequest): Promise<void>;
  /** false when the user gives up on choosing a file. */
  exportComparison(id: string): Promise<boolean>;
  getWork(): Promise<Work | null>;
  getDraft(): Promise<Draft | null>;
  saveDraft(draft: Draft<string>): Promise<void>;
  /** The files of an old comparison, to use them again. Those that are gone are left out. */
  reuseAttachments(comparison: string): Promise<Attachment[]>;
  pickAttachments(): Promise<Attachment[]>;
  attachImage(name: string, data: Uint8Array): Promise<Attachment>;
  /** The picture as a `data:` address, or null when it is gone. */
  previewAttachment(id: string): Promise<string | null>;
}

export const AI_COMPARE_CHANNELS = {
  listComparisons: 'ai-compare:list',
  searchComparisons: 'ai-compare:search',
  getComparison: 'ai-compare:get',
  deleteComparison: 'ai-compare:delete',
  startComparison: 'ai-compare:start',
  stop: 'ai-compare:stop',
  retryAnswer: 'ai-compare:retry',
  setKind: 'ai-compare:kind',
  setVerdict: 'ai-compare:verdict',
  judge: 'ai-compare:judge',
  exportComparison: 'ai-compare:export',
  getWork: 'ai-compare:work',
  getDraft: 'ai-compare:draft',
  saveDraft: 'ai-compare:save-draft',
  reuseAttachments: 'ai-compare:reuse-attachments',
  pickAttachments: 'ai-compare:pick-attachments',
  attachImage: 'ai-compare:attach-image',
  previewAttachment: 'ai-compare:preview-attachment',
} as const satisfies Record<keyof AiCompareApi, string>;

/** Used by the preload script only, with the path of a file the user dropped. */
export const ATTACH_PATH_CHANNEL = 'ai-compare:attach-path';

export type AiCompareEvent =
  | { type: 'answer'; comparison: string; answer: Answer }
  /** What an answer says from the character `from` on. */
  | { type: 'answer-text'; comparison: string; answer: string; from: number; text: string }
  | { type: 'judged'; comparison: string }
  | { type: 'work'; work: Work | null }
  /** The history changed. */
  | { type: 'history' }
  | { type: 'show-comparison'; comparison: string };
