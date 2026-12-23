import type { EnvStatus, ProviderId } from './provider';
import type { ChangedFile, DirectoryEntry, FileContent, HistoryEntry, Project, UsageRow, WorkspaceChanges } from './workspace';
import type { ModelOption, Origin, RequestAnswer, SessionEvent, SessionSettings, SessionSnapshot, UsageLimit } from './session';

export interface NewSession {
  provider: ProviderId;
  cwd: string;
  settings: SessionSettings;
  prompt: string;
  /** Works on a copy of the project, on its own branch. */
  isolate: boolean;
  /** Works where another conversation works. `cwd` and `isolate` are then ignored. */
  origin: Origin | null;
}

/** Everything the interface can ask the main process to do. */
export interface DuetoApi {
  checkEnvironment(provider: ProviderId): Promise<EnvStatus>;
  listModels(provider: ProviderId): Promise<ModelOption[]>;
  openExternal(url: string): Promise<void>;
  pickFolder(): Promise<string | null>;
  listSessions(): Promise<SessionSnapshot[]>;
  /** null when the user declined to trust the folder. */
  createSession(session: NewSession): Promise<SessionSnapshot | null>;
  sendMessage(sessionId: string, text: string): Promise<void>;
  answerRequest(sessionId: string, requestId: string, answer: RequestAnswer): Promise<void>;
  interruptSession(sessionId: string): Promise<void>;
  updateSettings(sessionId: string, changes: Partial<SessionSettings>): Promise<void>;
  closeSession(sessionId: string): Promise<void>;
  listLimits(): Promise<Partial<Record<ProviderId, UsageLimit[]>>>;

  listProjects(): Promise<Project[]>;
  removeProject(path: string): Promise<void>;
  /** null when the user declined to trust the folder. */
  openHistory(entry: HistoryEntry): Promise<SessionSnapshot | null>;
  usageByProject(): Promise<UsageRow[]>;

  /** Whether conversations in this folder can have their own copy. */
  canIsolate(cwd: string): Promise<boolean>;
  commitChanges(cwd: string, message: string): Promise<void>;
  /** Commits of the conversation's branch that its base does not have. */
  countPendingCommits(sessionId: string): Promise<number>;
  mergeWorktree(sessionId: string): Promise<void>;
  /** Ignored files in the conversation's copy, which removing it would delete. */
  listIgnored(sessionId: string): Promise<string[]>;
  /** Closes the conversation and removes its copy of the project. */
  removeWorktree(sessionId: string): Promise<{ branchKept: boolean }>;

  getChanges(cwd: string): Promise<WorkspaceChanges>;
  getFileDiff(cwd: string, file: ChangedFile): Promise<string>;
  listDirectory(cwd: string, path: string): Promise<DirectoryEntry[]>;
  readFile(cwd: string, path: string): Promise<FileContent>;

  startTerminal(cwd: string, cols: number, rows: number): Promise<string>;
  writeTerminal(id: string, data: string): Promise<void>;
  resizeTerminal(id: string, cols: number, rows: number): Promise<void>;
  stopTerminal(id: string): Promise<void>;
}

export const CHANNELS = {
  checkEnvironment: 'env:check',
  listModels: 'env:models',
  openExternal: 'shell:open-external',
  pickFolder: 'dialog:pick-folder',
  listSessions: 'session:list',
  createSession: 'session:create',
  sendMessage: 'session:send',
  answerRequest: 'session:answer',
  interruptSession: 'session:interrupt',
  updateSettings: 'session:settings',
  closeSession: 'session:close',
  listLimits: 'limits:list',
  listProjects: 'project:list',
  removeProject: 'project:remove',
  openHistory: 'project:open-history',
  usageByProject: 'project:usage',
  canIsolate: 'workspace:can-isolate',
  commitChanges: 'workspace:commit',
  countPendingCommits: 'worktree:pending',
  mergeWorktree: 'worktree:merge',
  listIgnored: 'worktree:ignored',
  removeWorktree: 'worktree:remove',
  getChanges: 'workspace:changes',
  getFileDiff: 'workspace:diff',
  listDirectory: 'workspace:list',
  readFile: 'workspace:read',
  startTerminal: 'terminal:start',
  writeTerminal: 'terminal:write',
  resizeTerminal: 'terminal:resize',
  stopTerminal: 'terminal:stop',
} as const satisfies Record<keyof DuetoApi, string>;

export type AppEvent =
  | { type: 'session'; sessionId: string; seq: number; event: SessionEvent }
  | { type: 'limit'; provider: ProviderId; limit: UsageLimit }
  | { type: 'terminal-data'; id: string; data: string }
  | { type: 'terminal-exit'; id: string }
  /** The user clicked a notification. */
  | { type: 'show-session'; sessionId: string };

export const EVENT_CHANNEL = 'app:event';

export interface DuetoBridge extends DuetoApi {
  /** Returns a function that stops listening. */
  onEvent(listener: (event: AppEvent) => void): () => void;
}
