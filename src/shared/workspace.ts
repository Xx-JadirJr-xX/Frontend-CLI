import type { ProviderId } from './provider';

/** A conversation kept by one of the CLIs, started here or in the terminal. */
export interface HistoryEntry {
  provider: ProviderId;
  nativeId: string;
  title: string;
  /** Milliseconds. */
  updatedAt: number;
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

export type FileContent = { kind: 'text'; text: string } | { kind: 'binary' } | { kind: 'too-large'; bytes: number };

export interface UsageRow {
  provider: ProviderId;
  cwd: string;
  conversations: number;
  input: number;
  cached: number;
  output: number;
  costUsd: number | null;
}
