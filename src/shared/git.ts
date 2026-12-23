import type { ChangeKind } from './workspace';

/** The most commits the tree shows at once. */
export const MAX_COMMITS = 20_000;

export interface GitBranch {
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
