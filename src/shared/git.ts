import type { ChangeKind } from './workspace';

/** The most commits the tree shows at once. */
export const MAX_COMMITS = 20_000;

export interface GitBranch {
  /** The full name. The short one can also be a tag's. */
  ref: string;
  /** As the user knows it: `main`, `origin/main`. */
  name: string;
  remote: boolean;
  current: boolean;
  sha: string;
  /** Seconds. */
  date: number;
  upstream: string | null;
  /** The upstream was deleted on the server. */
  gone: boolean;
  ahead: number;
  behind: number;
  /** Folder of another copy where this branch is in use. */
  usedAt: string | null;
}

export interface GitStash {
  /** Identifies the entry even when others are added or removed. */
  sha: string;
  message: string;
  /** Seconds. */
  date: number;
}

export interface GitOverview {
  root: string;
  /** null when HEAD points straight to a commit. */
  branch: string | null;
  head: string | null;
  branches: GitBranch[];
  stashes: GitStash[];
  remotes: string[];
}

export interface GitRef {
  kind: 'head' | 'branch' | 'remote' | 'tag';
  name: string;
}

export interface GitCommit {
  sha: string;
  parents: string[];
  author: string;
  /** Seconds. */
  date: number;
  subject: string;
  refs: GitRef[];
}

export interface CommitFile {
  path: string;
  from: string | null;
  kind: ChangeKind;
  added: number | null;
  removed: number | null;
}

export interface CommitDetails {
  sha: string;
  author: string;
  email: string;
  date: number;
  message: string;
  parents: string[];
  /** Compared with the first parent. */
  files: CommitFile[];
}

export type GitOperation = 'merge' | 'rebase' | 'cherry-pick' | 'revert';

/** `conflict` stops halfway for the user. `nothing` means it was already up to date. */
export type Outcome = 'done' | 'conflict' | 'nothing';

export interface ConflictFile {
  path: string;
  /** Whether each side still has the file. */
  ours: boolean;
  theirs: boolean;
}

export interface ConflictText {
  text: string;
  /** How many characters Git repeats in its marks. Projects can change it for a file. */
  markerSize: number;
}

export interface GitProgress {
  /** null when a restored stash left the conflicts, and there is nothing to continue. */
  operation: GitOperation | null;
  conflicts: ConflictFile[];
}

export interface UndoPoint {
  /** What would be undone, in words. */
  label: string;
  /** The result is already on the server. */
  published: boolean;
}

export interface GitState {
  progress: GitProgress | null;
  undo: UndoPoint | null;
}

/** What each side of a conflict is. While rebasing, Git swaps the usual meaning of "ours". */
export function sideNames(operation: GitOperation | null): { ours: string; theirs: string } {
  switch (operation) {
    case 'rebase':
      return { ours: 'Branch de destino', theirs: 'Seu commit' };
    case 'cherry-pick':
      return { ours: 'Sua branch', theirs: 'Commit trazido' };
    case 'revert':
      return { ours: 'Sua branch', theirs: 'Sem o commit' };
    case 'merge':
      return { ours: 'Sua branch', theirs: 'Branch integrada' };
    case null:
      return { ours: 'Versão atual', theirs: 'Versão guardada' };
  }
}

export interface GraphEdge {
  from: number;
  to: number;
  color: number;
}

export interface GraphRow {
  column: number;
  color: number;
  /** From the top of the row to its middle. */
  above: GraphEdge[];
  /** From the middle of the row to its bottom. */
  below: GraphEdge[];
}

export interface Graph {
  rows: GraphRow[];
  columns: number;
}

/**
 * Places commits, given newest first, on columns. A column is reserved for the
 * parent its line leads to, and never moves, so every line is straight except
 * where it joins or leaves a commit.
 */
export function layoutGraph(commits: Pick<GitCommit, 'sha' | 'parents'>[]): Graph {
  const lanes: (string | null)[] = [];
  let columns = 0;
  const reserve = (sha: string): number => {
    const free = lanes.indexOf(null);
    const lane = free < 0 ? lanes.length : free;
    lanes[lane] = sha;
    return lane;
  };
  const rows = commits.map(({ sha, parents }): GraphRow => {
    const known = lanes.indexOf(sha);
    const column = known < 0 ? reserve(sha) : known;
    const above: GraphEdge[] = [];
    lanes.forEach((target, lane) => {
      if (target === null || (known < 0 && lane === column)) return;
      above.push({ from: lane, to: target === sha ? column : lane, color: lane });
    });
    lanes.forEach((target, lane) => {
      if (target === sha) lanes[lane] = null;
    });
    const passing = lanes.flatMap((target, lane) => (target === null ? [] : [lane]));
    const below: GraphEdge[] = passing.map((lane) => ({ from: lane, to: lane, color: lane }));
    parents.forEach((parent, index) => {
      // The main line goes on straight down, even when another line already leads to the same
      // parent. The two meet there.
      let lane = index === 0 ? column : lanes.indexOf(parent);
      if (index === 0) lanes[column] = parent;
      else if (lane < 0) lane = reserve(parent);
      below.push({ from: column, to: lane, color: index === 0 ? column : lane });
    });
    while (lanes.length && lanes.at(-1) === null) lanes.pop();
    columns = Math.max(columns, column + 1, ...above.map(({ from }) => from + 1), ...below.map(({ to }) => to + 1));
    return { column, color: column, above, below };
  });
  return { rows, columns };
}
