import { DatabaseSync } from 'node:sqlite';
import { folderKey } from '@platform/main/folders';
import type { ProviderId } from '@platform/shared/provider';
import { Conversations } from './conversations';
import type { TokenUsage, Worktree } from '@platform/shared/session';
import type { UsageRow } from '@tool/shared/workspace';

/** Each entry upgrades the schema by one version. Never edit one that has shipped. */
const MIGRATIONS = [
  `CREATE TABLE trusted_folders (path TEXT PRIMARY KEY, trusted_at INTEGER NOT NULL);
   CREATE TABLE usage (
     provider TEXT NOT NULL,
     native_id TEXT NOT NULL,
     cwd TEXT NOT NULL,
     model TEXT,
     input INTEGER NOT NULL,
     cached INTEGER NOT NULL,
     output INTEGER NOT NULL,
     cost_usd REAL,
     updated_at INTEGER NOT NULL,
     PRIMARY KEY (provider, native_id)
   );`,
  `CREATE TABLE projects (path TEXT PRIMARY KEY COLLATE NOCASE, opened_at INTEGER NOT NULL);
   INSERT OR IGNORE INTO projects SELECT cwd, MAX(updated_at) FROM usage GROUP BY cwd COLLATE NOCASE;`,
  `CREATE TABLE worktrees (
     path TEXT PRIMARY KEY COLLATE NOCASE,
     cwd TEXT NOT NULL COLLATE NOCASE,
     branch TEXT NOT NULL,
     base TEXT,
     project TEXT NOT NULL COLLATE NOCASE
   );`,
  `CREATE TABLE conversations (
     provider TEXT NOT NULL,
     native_id TEXT NOT NULL,
     title TEXT,
     pinned INTEGER NOT NULL DEFAULT 0,
     archived INTEGER NOT NULL DEFAULT 0,
     PRIMARY KEY (provider, native_id)
   );
   CREATE TABLE indexed (provider TEXT NOT NULL, native_id TEXT NOT NULL, updated_at INTEGER NOT NULL, PRIMARY KEY (provider, native_id));
   CREATE VIRTUAL TABLE messages USING fts5(provider UNINDEXED, native_id UNINDEXED, content, tokenize = 'unicode61 remove_diacritics 2');`,
];

export interface UsageRecord {
  provider: ProviderId;
  nativeId: string;
  cwd: string;
  model: string | null;
  usage: TokenUsage;
}

/** What the app itself remembers. Conversations live in each CLI's own history. */
export class Store {
  protected readonly db: DatabaseSync;
  readonly conversations: Conversations;

  constructor(file: string) {
    this.db = new DatabaseSync(file);
    this.conversations = new Conversations(this.db);
    this.db.exec('PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 3000;');
    const { user_version: version } = this.db.prepare('PRAGMA user_version').get() as { user_version: number };
    MIGRATIONS.slice(version).forEach((sql, index) => {
      this.db.exec(`BEGIN; ${sql} PRAGMA user_version = ${version + index + 1}; COMMIT;`);
    });
  }

  /** Those trusted here before the list became common to every tool. The projects as the user wrote them, the others only to be trusted. */
  trustedFolders(): { path: string; usedAt: number }[] {
    const projects = this.db.prepare('SELECT path, opened_at AS usedAt FROM projects').all();
    const others = this.db.prepare('SELECT path, 0 AS usedAt FROM trusted_folders ORDER BY path').all();
    const trusted = new Set(others.map(({ path }) => String(path)));
    return [...projects.filter(({ path }) => trusted.has(folderKey(String(path)))), ...others].map((row) => ({ path: String(row.path), usedAt: Number(row.usedAt) }));
  }

  /** The CLIs report totals per conversation, so the latest report replaces the previous one. */
  recordUsage({ provider, nativeId, cwd, model, usage }: UsageRecord): void {
    this.db
      .prepare('INSERT OR REPLACE INTO usage VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run(provider, nativeId, cwd, model, usage.input, usage.cached, usage.output, usage.costUsd, Date.now());
  }

  /** Most recently used first. */
  listProjects(): string[] {
    return this.db.prepare('SELECT path FROM projects ORDER BY opened_at DESC').all().map((row) => String(row.path));
  }

  touchProject(path: string): void {
    this.db
      .prepare('INSERT INTO projects VALUES (?, ?) ON CONFLICT (path) DO UPDATE SET opened_at = excluded.opened_at')
      .run(path, Date.now());
  }

  /** Takes the project off the list. Its files and conversations are not touched. */
  removeProject(path: string): void {
    this.db.prepare('DELETE FROM projects WHERE path = ?').run(path);
  }

  addWorktree({ path, cwd, branch, base, project }: Worktree): void {
    this.db.prepare('INSERT INTO worktrees VALUES (?, ?, ?, ?, ?)').run(path, cwd, branch, base, project);
  }

  worktreesOf(project: string): Worktree[] {
    return this.db.prepare('SELECT * FROM worktrees WHERE project = ?').all(project).map((row) => ({ ...row }) as unknown as Worktree);
  }

  worktreeAt(cwd: string): Worktree | null {
    const row = this.db.prepare('SELECT * FROM worktrees WHERE cwd = ?').get(cwd);
    return row ? ({ ...row } as unknown as Worktree) : null;
  }

  removeWorktree(path: string): void {
    this.db.prepare('DELETE FROM worktrees WHERE path = ?').run(path);
  }

  usageByProject(): UsageRow[] {
    const rows = this.db
      .prepare(
        `SELECT provider, cwd, COUNT(*) AS conversations, SUM(input) AS input, SUM(cached) AS cached,
                SUM(output) AS output, SUM(cost_usd) AS costUsd
         FROM usage GROUP BY provider, cwd COLLATE NOCASE ORDER BY SUM(input) + SUM(output) DESC`,
      )
      .all();
    return rows.map((row) => ({ ...row }) as unknown as UsageRow);
  }

  close(): void {
    this.db.close();
  }
}
