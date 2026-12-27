import type { ProviderId } from '@platform/shared/provider';
import type { OpenPull, PullSource, PullVerdict } from '@platform/shared/pull';
import type { Commands, Review } from './review';

export interface AiChoice {
  provider: ProviderId;
  /** null uses the default of the CLI. */
  model: string | null;
  effort: string | null;
}

export interface Options {
  /** One or two. With two, each one checks what the other found. */
  ais: AiChoice[];
  /** Every AI looks through every lens, in place of sharing them. */
  deep: boolean;
  /** Compiles the pull request and uses the application. */
  run: boolean;
  scenarios: number;
  /** In minutes, for one answer of an AI. */
  answerLimit: number;
  /** In minutes, for one command. */
  commandLimit: number;
}
/** The least and the most of each number. */
export const LIMITS = { scenarios: [1, 60], answerLimit: [2, 180], commandLimit: [1, 180] } as const satisfies Partial<Record<keyof Options, readonly [number, number]>>;

/** A folder the user picked in a window of the system. The page only gets a name for it. */
export interface Choice {
  id: string;
  name: string;
}
/** The address of a pull request, a folder that was picked and two branches of it, or a review to be done again. */
export type NewSource = { address: string } | { choice: string; base: string; head: string } | { again: string };

export interface ReviewSummary {
  id: string;
  source: PullSource;
  title: string;
  running: boolean;
  /** null while it goes on. */
  verdict: PullVerdict | null;
  startedAt: number;
}

export type ReportFormat = 'html' | 'markdown' | 'json';

/** What the interface can ask the main process to do, besides what the platform offers. */
export interface PrReviewerApi {
  listReviews(): Promise<ReviewSummary[]>;
  openReview(id: string): Promise<Review>;
  /** null when the user gives up. */
  chooseRepository(): Promise<Choice | null>;
  /** The pull requests that are open in a repository of GitHub, as `owner/name`. */
  listPulls(repo: string): Promise<OpenPull[]>;
  /** Resolves when it has begun. */
  startReview(source: NewSource, options: Options): Promise<Review>;
  /** The commands that may run, or null to run nothing. */
  answerCommands(id: string, commands: Commands | null): Promise<void>;
  stopReview(): Promise<void>;
  /** Goes to the recycle bin. */
  deleteReview(id: string): Promise<void>;
  /** As a `data:` address. */
  picture(id: string, name: string): Promise<string>;
  logs(id: string): Promise<string[]>;
  /** The end of it, when it is long. */
  readLog(id: string, name: string): Promise<string>;
  /** Where it was saved. null when the user gives up. */
  saveReport(id: string, format: ReportFormat): Promise<string | null>;
  /** Puts the report in the pull request, on GitHub. false when the user gives up. */
  commentReview(id: string): Promise<boolean>;
  /** The repositories whose commands were approved before. */
  savedCommands(): Promise<string[]>;
  forgetCommands(repo: string): Promise<void>;
}

export const PR_REVIEWER_CHANNELS = {
  listReviews: 'pr-reviewer:list-reviews',
  openReview: 'pr-reviewer:open-review',
  chooseRepository: 'pr-reviewer:choose-repository',
  listPulls: 'pr-reviewer:list-pulls',
  startReview: 'pr-reviewer:start-review',
  answerCommands: 'pr-reviewer:answer-commands',
  stopReview: 'pr-reviewer:stop-review',
  deleteReview: 'pr-reviewer:delete-review',
  picture: 'pr-reviewer:picture',
  logs: 'pr-reviewer:logs',
  readLog: 'pr-reviewer:read-log',
  saveReport: 'pr-reviewer:save-report',
  commentReview: 'pr-reviewer:comment-review',
  savedCommands: 'pr-reviewer:saved-commands',
  forgetCommands: 'pr-reviewer:forget-commands',
} as const satisfies Record<keyof PrReviewerApi, string>;

export type PrReviewerEvent = { type: 'pr-review'; review: Review };
