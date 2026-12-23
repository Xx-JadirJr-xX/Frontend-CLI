import type { CliHistoryEntry } from '@platform/shared/session';
import type { ProviderId } from '@platform/shared/provider';

/** A conversation kept by one of the CLIs, with what the user did with it here. */
export interface HistoryEntry extends CliHistoryEntry {
  pinned: boolean;
  archived: boolean;
}

export interface ConversationChange {
  title?: string;
  pinned?: boolean;
  archived?: boolean;
}

export interface ConversationHit {
  entry: HistoryEntry;
  /** The words found are between \u0001 and \u0002. */
  snippet: string;
}

export interface Project {
  path: string;
  history: HistoryEntry[];
  /** Providers whose history could not be read. */
  failed: ProviderId[];
}

export type ChangeKind = 'add' | 'update' | 'delete' | 'rename' | 'conflict';

export interface ChangedFile {
  /** Relative to the repository root, with forward slashes. */
  path: string;
  /** Previous path of a renamed file. */
  from: string | null;
  kind: ChangeKind;
  untracked: boolean;
  /** null for binary files. */
  added: number | null;
  removed: number | null;
}

/** Enough for a glance, without comparing any file. */
export interface RepositorySummary {
  branch: string | null;
  changed: number;
}

export interface WorkspaceChanges {
  /** null outside a Git repository. */
  root: string | null;
  branch: string | null;
  files: ChangedFile[];
}

export interface DirectoryEntry {
  name: string;
  path: string;
  directory: boolean;
}

export type FileContent = { kind: 'text'; text: string; /** Saving it back would damage it, as in another encoding. */ readOnly: boolean } | { kind: 'binary' } | { kind: 'too-large'; bytes: number };

export interface UsageRow {
  provider: ProviderId;
  cwd: string;
  conversations: number;
  input: number;
  cached: number;
  output: number;
  costUsd: number | null;
}

export interface TextSearch {
  query: string;
  regex: boolean;
  matchCase: boolean;
}

export interface TextMatch {
  path: string;
  line: number;
  text: string;
}

export interface TextSearchResult {
  matches: TextMatch[];
  /** There were too many to show. */
  more: boolean;
}
