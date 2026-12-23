import type { CommitDetails, CommitFile, ConflictText, GitCommit, GitOverview, GitState, Outcome } from './git';
import type { Instructions, McpScope, McpServer, NewMcpServer } from './extensions';
import type { EnvStatus, ProviderId } from './provider';
import type { ChangedFile, ConversationChange, ConversationHit, DirectoryEntry, FileContent, HistoryEntry, Project, RepositorySummary, TextSearch, TextSearchResult, UsageRow, WorkspaceChanges } from './workspace';
import type { AppSettings, SettingsChange } from './settings';
import type { AgentCommand, Attachment, ModelOption, Origin, RequestAnswer, SessionEvent, SessionSettings, SessionSnapshot, UsageLimit } from './session';

export interface NewSession {
  provider: ProviderId;
  cwd: string;
  settings: SessionSettings;
  prompt: string;
  /** Ids given by `attachImage` and the like. */
  attachments: string[];
  /** Works on a copy of the project, on its own branch. */
  isolate: boolean;
  /** Works where another conversation works. `cwd` and `isolate` are then ignored. */
  origin: Origin | null;
}

type MovedFile = Pick<CommitFile, 'path' | 'from'>;

/** The Git tool. Whatever changes files is refused while an agent works in the repository. */
export interface GitApi {
  /** null outside a repository. */
  gitOverview(cwd: string): Promise<GitOverview | null>;
  /** Newest first, from every branch. */
  gitCommits(cwd: string, limit: number): Promise<GitCommit[]>;
  gitCommit(cwd: string, sha: string): Promise<CommitDetails>;
  gitCommitDiff(cwd: string, sha: string, file: MovedFile): Promise<string>;
  gitCommitFiles(cwd: string, message: string, files: MovedFile[]): Promise<void>;
  gitFetch(cwd: string): Promise<void>;
  /** Only moves forward. false when both sides have new commits. */
  gitPull(cwd: string): Promise<boolean>;
  gitPullDiverged(cwd: string, how: 'merge' | 'rebase'): Promise<Outcome>;
  /** Never forced. false when the server has commits this copy lacks. */
  gitPush(cwd: string): Promise<boolean>;
  /** Replaces the branch on the server, unless that would drop commits never seen here. */
  gitPushReplacing(cwd: string): Promise<void>;
  gitState(cwd: string): Promise<GitState>;
  /** Branches are given by their full name, as in `GitBranch.ref`. */
  gitMerge(cwd: string, ref: string): Promise<Outcome>;
  gitRebase(cwd: string, onto: string): Promise<Outcome>;
  gitCherryPick(cwd: string, sha: string): Promise<Outcome>;
  gitRevert(cwd: string, sha: string): Promise<Outcome>;
  gitContinue(cwd: string): Promise<Outcome>;
  gitSkip(cwd: string): Promise<Outcome>;
  gitAbort(cwd: string): Promise<void>;
  gitUndo(cwd: string): Promise<void>;
  /** The file with Git's marks, or null when only a whole side can be chosen. */
  gitReadConflict(cwd: string, path: string): Promise<ConflictText | null>;
  gitResolveConflict(cwd: string, path: string, original: string, content: string): Promise<void>;
  gitTakeSide(cwd: string, path: string, side: 'ours' | 'theirs'): Promise<void>;
  gitCreateBranch(cwd: string, name: string, start: string, checkout: boolean): Promise<void>;
  gitSwitchBranch(cwd: string, name: string, remote: boolean): Promise<void>;
  /** false when the branch has commits found nowhere else and was kept. */
  gitDeleteBranch(cwd: string, name: string, force: boolean): Promise<boolean>;
  gitSaveStash(cwd: string, message: string): Promise<void>;
  gitRestoreStash(cwd: string, sha: string): Promise<void>;
  gitDropStash(cwd: string, sha: string): Promise<void>;
}

/** Everything the interface can ask the main process to do. */
export interface AppApi extends GitApi {
  getSettings(): Promise<AppSettings>;
  updateSettings(changes: SettingsChange): Promise<AppSettings>;
  /** Whether the shortcut in the settings is active, and not taken by another program. */
  globalShortcutWorks(): Promise<boolean>;
  checkEnvironment(provider: ProviderId): Promise<EnvStatus>;
  listModels(provider: ProviderId): Promise<ModelOption[]>;
  /** Commands and skills available in this folder. */
  listCommands(provider: ProviderId, cwd: string): Promise<AgentCommand[]>;
  /** Without a folder, only what is set for every project. */
  listMcpServers(provider: ProviderId, cwd: string | null): Promise<McpServer[]>;
  addMcpServer(provider: ProviderId, cwd: string | null, server: NewMcpServer): Promise<void>;
  /** Resolves to the places to choose from when the server is in more than one. Then nothing was removed. */
  removeMcpServer(provider: ProviderId, cwd: string | null, name: string, scope: McpScope | null): Promise<McpScope[]>;
  readInstructions(cwd: string | null): Promise<Instructions[]>;
  /** `cwd` null writes the user's own. Fails when the file is no longer what `original` says. */
  writeInstructions(provider: ProviderId, cwd: string | null, original: string | null, text: string): Promise<void>;
  openExternal(url: string): Promise<void>;
  /** Also asks whether the folder is trusted. null when the user gives up on either. */
  pickFolder(): Promise<string | null>;
  listSessions(): Promise<SessionSnapshot[]>;
  /** null when the user declined to trust the folder. */
  createSession(session: NewSession): Promise<SessionSnapshot | null>;
  sendMessage(sessionId: string, text: string, attachments: string[]): Promise<void>;

  attachImage(name: string, data: Uint8Array): Promise<Attachment>;
  /** Lets the user choose. Empty when they give up. */
  pickAttachments(): Promise<Attachment[]>;
  previewAttachment(id: string): Promise<string | null>;
  answerRequest(sessionId: string, requestId: string, answer: RequestAnswer): Promise<void>;
  interruptSession(sessionId: string): Promise<void>;
  updateSession(sessionId: string, changes: Partial<SessionSettings>): Promise<void>;
  closeSession(sessionId: string): Promise<void>;
  listLimits(): Promise<Partial<Record<ProviderId, UsageLimit[]>>>;

  listProjects(): Promise<Project[]>;
  removeProject(path: string): Promise<void>;
  /** null when the user declined to trust the folder. */
  openHistory(entry: HistoryEntry): Promise<SessionSnapshot | null>;
  updateConversation(provider: ProviderId, nativeId: string, change: ConversationChange): Promise<void>;
  renameSession(sessionId: string, title: string): Promise<void>;
  /** `unread` conversations were not searched yet. Asking again reads more of them. */
  searchConversations(query: string): Promise<{ hits: ConversationHit[]; unread: number }>;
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

  getSummary(cwd: string): Promise<RepositorySummary | null>;
  getChanges(cwd: string): Promise<WorkspaceChanges>;
  getFileDiff(cwd: string, file: ChangedFile): Promise<string>;
  /** Paths inside the project, best match first. */
  searchFiles(cwd: string, query: string, limit: number, committedOnly: boolean): Promise<string[]>;
  searchText(cwd: string, search: TextSearch): Promise<TextSearchResult>;
  listDirectory(cwd: string, path: string): Promise<DirectoryEntry[]>;
  readFile(cwd: string, path: string): Promise<FileContent>;
  /** Fails, writing nothing, when the file is no longer what `original` says. */
  writeFile(cwd: string, path: string, original: string, content: string): Promise<void>;
  /** So the app can ask before it closes. */
  setUnsavedFiles(count: number): Promise<void>;

  startTerminal(cwd: string, cols: number, rows: number): Promise<string>;
  writeTerminal(id: string, data: string): Promise<void>;
  resizeTerminal(id: string, cols: number, rows: number): Promise<void>;
  stopTerminal(id: string): Promise<void>;
}

export const CHANNELS = {
  checkEnvironment: 'env:check',
  listModels: 'env:models',
  listCommands: 'env:commands',
  listMcpServers: 'extension:list-servers',
  addMcpServer: 'extension:add-server',
  removeMcpServer: 'extension:remove-server',
  readInstructions: 'extension:read-instructions',
  writeInstructions: 'extension:write-instructions',
  openExternal: 'shell:open-external',
  pickFolder: 'dialog:pick-folder',
  listSessions: 'session:list',
  createSession: 'session:create',
  sendMessage: 'session:send',
  attachImage: 'attachment:image',
  pickAttachments: 'attachment:pick',
  previewAttachment: 'attachment:preview',
  answerRequest: 'session:answer',
  interruptSession: 'session:interrupt',
  updateSession: 'session:settings',
  getSettings: 'settings:get',
  updateSettings: 'settings:update',
  globalShortcutWorks: 'settings:global-shortcut-works',
  closeSession: 'session:close',
  listLimits: 'limits:list',
  listProjects: 'project:list',
  removeProject: 'project:remove',
  openHistory: 'project:open-history',
  updateConversation: 'conversation:update',
  renameSession: 'session:rename',
  searchConversations: 'conversation:search',
  usageByProject: 'project:usage',
  canIsolate: 'workspace:can-isolate',
  commitChanges: 'workspace:commit',
  countPendingCommits: 'worktree:pending',
  mergeWorktree: 'worktree:merge',
  listIgnored: 'worktree:ignored',
  removeWorktree: 'worktree:remove',
  getSummary: 'workspace:summary',
  getChanges: 'workspace:changes',
  getFileDiff: 'workspace:diff',
  searchFiles: 'workspace:search-files',
  searchText: 'workspace:search-text',
  listDirectory: 'workspace:list',
  readFile: 'workspace:read',
  writeFile: 'workspace:write',
  setUnsavedFiles: 'workspace:unsaved',
  gitOverview: 'git:overview',
  gitCommits: 'git:commits',
  gitCommit: 'git:commit',
  gitCommitDiff: 'git:commit-diff',
  gitCommitFiles: 'git:commit-files',
  gitFetch: 'git:fetch',
  gitPull: 'git:pull',
  gitPush: 'git:push',
  gitPullDiverged: 'git:pull-diverged',
  gitPushReplacing: 'git:push-replacing',
  gitState: 'git:state',
  gitMerge: 'git:merge',
  gitRebase: 'git:rebase',
  gitCherryPick: 'git:cherry-pick',
  gitRevert: 'git:revert',
  gitContinue: 'git:continue',
  gitSkip: 'git:skip',
  gitAbort: 'git:abort',
  gitUndo: 'git:undo',
  gitReadConflict: 'git:read-conflict',
  gitResolveConflict: 'git:resolve-conflict',
  gitTakeSide: 'git:take-side',
  gitCreateBranch: 'git:create-branch',
  gitSwitchBranch: 'git:switch-branch',
  gitDeleteBranch: 'git:delete-branch',
  gitSaveStash: 'git:save-stash',
  gitRestoreStash: 'git:restore-stash',
  gitDropStash: 'git:drop-stash',
  startTerminal: 'terminal:start',
  writeTerminal: 'terminal:write',
  resizeTerminal: 'terminal:resize',
  stopTerminal: 'terminal:stop',
} as const satisfies Record<keyof AppApi, string>;

export type AppEvent =
  | { type: 'session'; sessionId: string; seq: number; event: SessionEvent }
  | { type: 'settings'; settings: AppSettings }
  | { type: 'limit'; provider: ProviderId; limit: UsageLimit }
  | { type: 'terminal-data'; id: string; data: string }
  | { type: 'terminal-exit'; id: string }
  /** The user clicked a notification. */
  | { type: 'new-session' }
  | { type: 'show-session'; sessionId: string };

export const EVENT_CHANNEL = 'app:event';

/** Used by the preload script only, which finds out the path. Never offered to the page. */
export const ATTACH_PATH_CHANNEL = 'attachment:path';

export interface AppBridge extends AppApi {
  /** Returns a function that stops listening. */
  onEvent(listener: (event: AppEvent) => void): () => void;
  /**
   * Adds a file the user dropped. null for one that is not on disk, like a picture from the
   * clipboard. Takes the `File` itself: the page can hold one only if the user gave it.
   */
  attachFile(file: File): Promise<Attachment | null>;
}
