import type { ProviderId } from '@platform/shared/provider';
import type { PullSource, PullVerdict } from '@platform/shared/pull';
import type { Pull } from './pull';
import type { Decision, Project, Run, RunSummary, Screen, Step } from './model';

/** A reference the user picked in a window of the system. The page only gets a name for it. */
export interface Choice {
  id: string;
  name: string;
}

/** An address, or the id of a window or of a program that was picked. */
export type TargetChoice = string | { choice: string };

/** A program that is open now. */
export interface WindowChoice extends Choice {
  /** The name of the file of the program. */
  program: string;
  width: number;
  height: number;
}

export interface NewProject {
  name: string;
  /** One of the two: the id of a choice, or the address of a site. */
  reference: { choice: string } | { url: string };
  target: TargetChoice;
}

export interface ProjectSummary {
  id: string;
  name: string;
  screens: number;
  updatedAt: number;
}

export interface AiChoice {
  provider: ProviderId;
  /** null uses the default of the CLI. */
  model: string | null;
  effort: string | null;
}

export interface NewPull {
  /** The address of a pull request, or a folder that was picked and two branches of it. */
  source: { address: string } | { choice: string; base: string; head: string };
  /** The review of the prototype that shows how the application looks. */
  projectId: string | null;
}

export interface PullSummary {
  id: string;
  source: PullSource;
  title: string;
  running: boolean;
  /** null when it was never reviewed. */
  verdict: PullVerdict | null;
  updatedAt: number;
}

/** One line of the conversation with the agent that leads a review. */
export type ChatLine = { id: string; text: string } & ({ kind: 'user' | 'assistant' | 'error' } | { kind: 'action'; state: 'running' | 'ok' | 'failed' });

export interface AgentChat {
  projectId: string;
  running: boolean;
  /** It cannot go on. */
  closed: boolean;
  lines: ChatLine[];
}

export type ReportFormat = 'html' | 'markdown';

/** What the interface can ask the main process to do, besides what the platform offers. */
export interface DesignerReviewApi {
  listProjects(): Promise<ProjectSummary[]>;
  openProject(id: string): Promise<{ project: Project; runs: RunSummary[] }>;
  /** null when the user gives up. */
  chooseReference(kind: 'file' | 'folder'): Promise<Choice | null>;
  listWindows(): Promise<WindowChoice[]>;
  /** null when the user gives up. */
  chooseProgram(): Promise<Choice | null>;
  createProject(project: NewProject): Promise<Project>;
  /** Reads the original again. Screens and decisions stay. */
  refreshReference(id: string): Promise<Project>;
  updateProject(id: string, changes: { name?: string; target?: TargetChoice; frame?: boolean; online?: boolean; screens?: Screen[] }): Promise<Project>;
  /** Another address of a reference that is a site. */
  addAddress(id: string, url: string): Promise<Project>;
  /** How many pixels of an image make one of the screen. */
  setScale(id: string, boardId: string, scale: number): Promise<Project>;
  /** Goes to the recycle bin. */
  deleteProject(id: string): Promise<void>;
  /** The board as a `data:` address. */
  boardPicture(id: string, boardId: string): Promise<string>;
  /** Changes only what is given. A finding that is open and has no comment is no longer kept. */
  decide(id: string, screenId: string, key: string, change: Partial<Decision> & Pick<Decision, 'measured'>): Promise<Project>;

  /** Opens the application, or the prototype, and follows what the user does. Resolves once it is open. */
  startRecording(id: string, screenId: string, side: 'reference' | 'target'): Promise<void>;
  /**
   * `keep` puts the steps in the screen that was being recorded, in place of the ones it had. null when
   * there was nothing to keep.
   */
  stopRecording(keep: boolean): Promise<Project | null>;
  /** The AI finds its way to what is described, and the steps are kept in the screen. */
  navigate(id: string, screenId: string, goal: string, ai: AiChoice): Promise<Project>;
  /** Opens a prototype that is a site, for the user to sign in. Resolves when they are done. */
  signIn(id: string): Promise<void>;
  /** Forgets what the application under review, or the prototype, kept: sign-in, cart, preferences. */
  forgetSite(id: string, side: 'reference' | 'target'): Promise<void>;

  run(id: string, screenIds: string[], options: { links: boolean }): Promise<Run | null>;
  getRun(id: string, runId: string): Promise<Run>;
  runPicture(id: string, runId: string, file: string): Promise<string>;
  /** Asks the AI about the findings of a screen. */
  judge(id: string, runId: string, screenId: string, ai: AiChoice): Promise<Run>;
  /** What the user had to do in the window of the application is done. */
  goOn(): Promise<void>;
  stop(): Promise<void>;
  /** An agent reviews the whole prototype by itself. `note` is what the user wants it to know. */
  startAgent(id: string, ai: AiChoice, note: string): Promise<void>;
  /** The conversation that is going on, for a page that has just opened. */
  agentChat(): Promise<AgentChat | null>;
  tellAgent(text: string): Promise<void>;
  stopAgent(): Promise<void>;
  closeAgent(): Promise<void>;
  /** Of one run or, without one, of the whole prototype. null when the user gives up on choosing where. */
  saveReport(id: string, runId: string | null, format: ReportFormat): Promise<string | null>;

  listPulls(): Promise<PullSummary[]>;
  /** null when the user gives up. */
  chooseRepository(): Promise<Choice | null>;
  createPull(pull: NewPull): Promise<Pull>;
  openPull(id: string): Promise<Pull>;
  linkPull(id: string, projectId: string | null): Promise<Pull>;
  /** Begins to review the code and the look. `verifier` checks what was found, in a conversation of its own. */
  startPull(id: string, ai: AiChoice, verifier: AiChoice): Promise<Pull>;
  stopPull(): Promise<void>;
  /** Goes to the recycle bin. */
  deletePull(id: string): Promise<void>;
  savePullReport(id: string, format: ReportFormat): Promise<string | null>;
  /** Puts the report in the pull request, on GitHub. false when the user gives up. */
  commentPull(id: string): Promise<boolean>;
}

export const DESIGNER_REVIEW_CHANNELS = {
  listProjects: 'designer-review:list-projects',
  openProject: 'designer-review:open-project',
  chooseReference: 'designer-review:choose-reference',
  listWindows: 'designer-review:list-windows',
  chooseProgram: 'designer-review:choose-program',
  createProject: 'designer-review:create-project',
  refreshReference: 'designer-review:refresh-reference',
  updateProject: 'designer-review:update-project',
  addAddress: 'designer-review:add-address',
  setScale: 'designer-review:set-scale',
  deleteProject: 'designer-review:delete-project',
  boardPicture: 'designer-review:board-picture',
  decide: 'designer-review:decide',
  startRecording: 'designer-review:start-recording',
  stopRecording: 'designer-review:stop-recording',
  navigate: 'designer-review:navigate',
  signIn: 'designer-review:sign-in',
  forgetSite: 'designer-review:forget-site',
  run: 'designer-review:run',
  getRun: 'designer-review:get-run',
  runPicture: 'designer-review:run-picture',
  judge: 'designer-review:judge',
  goOn: 'designer-review:go-on',
  stop: 'designer-review:stop',
  startAgent: 'designer-review:start-agent',
  agentChat: 'designer-review:agent-chat',
  tellAgent: 'designer-review:tell-agent',
  stopAgent: 'designer-review:stop-agent',
  closeAgent: 'designer-review:close-agent',
  saveReport: 'designer-review:save-report',
  listPulls: 'designer-review:list-pulls',
  chooseRepository: 'designer-review:choose-repository',
  createPull: 'designer-review:create-pull',
  openPull: 'designer-review:open-pull',
  linkPull: 'designer-review:link-pull',
  startPull: 'designer-review:start-pull',
  stopPull: 'designer-review:stop-pull',
  deletePull: 'designer-review:delete-pull',
  savePullReport: 'designer-review:save-pull-report',
  commentPull: 'designer-review:comment-pull',
} as const satisfies Record<keyof DesignerReviewApi, string>;

export type DesignerReviewEvent =
  /** What is being done. null when nothing is. `waits` when only the user can go on. */
  | { type: 'review-work'; work: { text: string; waits: boolean } | null }
  | { type: 'review-recorded'; steps: Step[] }
  /** By an agent of outside, so the page has to read it again. */
  | { type: 'review-changed'; id: string }
  | { type: 'review-pull'; pull: Pull }
  | { type: 'review-chat'; chat: AgentChat | null }
  /** The user closed the window of the application. What was recorded is already kept, in the project given. */
  | { type: 'review-recording-closed'; project: Project | null };

