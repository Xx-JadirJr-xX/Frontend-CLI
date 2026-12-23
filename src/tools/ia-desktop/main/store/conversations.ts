import type { DatabaseSync } from 'node:sqlite';
import type { ConversationChange, HistoryEntry } from '@tools/ia-desktop/shared/workspace';

type Key = Pick<HistoryEntry, 'provider' | 'nativeId'>;

export interface SearchHit extends Key {
  /** A piece of the conversation, with the words found between \u0001 and \u0002. */
  snippet: string;
}

/** Each word may be the start of a longer one. Quotes keep the user's symbols from being read as operators. */
export function searchExpression(query: string): string | null {
  const words = query.match(/[\p{L}\p{N}_]+/gu);
  return words ? words.map((word) => `"${word}"*`).join(' ') : null;
}

/** What the app adds to the conversations the CLIs keep: a name, a place in the list and a way to find them. */
export class Conversations {
  constructor(private readonly db: DatabaseSync) {}

  /** Puts the user's names and marks on what came from a CLI. */
  decorate(entries: Omit<HistoryEntry, 'pinned' | 'archived'>[]): HistoryEntry[] {
    const read = this.db.prepare('SELECT title, pinned, archived FROM conversations WHERE provider = ? AND native_id = ?');
    return entries.map((entry) => {
      const saved = read.get(entry.provider, entry.nativeId) as { title: string | null; pinned: number; archived: number } | undefined;
      return { ...entry, title: saved?.title ?? entry.title, pinned: saved?.pinned === 1, archived: saved?.archived === 1 };
    });
  }

  pinned(): Key[] {
    return this.db.prepare('SELECT provider, native_id AS nativeId FROM conversations WHERE pinned = 1 AND archived = 0').all() as unknown as Key[];
  }

  update({ provider, nativeId }: Key, { title, pinned, archived }: ConversationChange): void {
    const flag = (value: boolean | undefined) => (value === undefined ? null : Number(value));
    this.db
      .prepare(
        `INSERT INTO conversations (provider, native_id, title, pinned, archived) VALUES (?1, ?2, ?3, COALESCE(?4, 0), COALESCE(?5, 0))
         ON CONFLICT (provider, native_id) DO UPDATE SET
           title = COALESCE(?3, title), pinned = COALESCE(?4, pinned), archived = COALESCE(?5, archived)`,
      )
      .run(provider, nativeId, title ?? null, flag(pinned), flag(archived));
  }

  /** Those that are new or have changed since they were last read. */
  outdated<T extends Key & Pick<HistoryEntry, 'updatedAt'>>(entries: T[]): T[] {
    const read = this.db.prepare('SELECT updated_at FROM indexed WHERE provider = ? AND native_id = ?');
    return entries.filter(({ provider, nativeId, updatedAt }) => {
      const row = read.get(provider, nativeId) as { updated_at: number } | undefined;
      return !row || row.updated_at < updatedAt;
    });
  }

  index({ provider, nativeId, updatedAt }: Key & Pick<HistoryEntry, 'updatedAt'>, text: string): void {
    this.db.exec('BEGIN');
    try {
      this.db.prepare('DELETE FROM messages WHERE provider = ? AND native_id = ?').run(provider, nativeId);
      this.db.prepare('INSERT INTO messages (provider, native_id, content) VALUES (?, ?, ?)').run(provider, nativeId, text);
      this.db.prepare('INSERT OR REPLACE INTO indexed VALUES (?, ?, ?)').run(provider, nativeId, updatedAt);
      this.db.exec('COMMIT');
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  /** Best first. `accept` leaves out what is indexed but no longer listed, before the limit counts. */
  search(query: string, limit: number, accept: (hit: Key) => boolean): SearchHit[] {
    const expression = searchExpression(query);
    if (!expression) return [];
    const hits: SearchHit[] = [];
    const rows = this.db
      .prepare(
        `SELECT provider, native_id AS nativeId, snippet(messages, 2, char(1), char(2), '…', 14) AS snippet
         FROM messages WHERE messages MATCH ? ORDER BY rank`,
      )
      .iterate(expression);
    for (const row of rows) {
      const hit = { ...row } as unknown as SearchHit;
      if (accept(hit)) hits.push(hit);
      if (hits.length === limit) break;
    }
    return hits;
  }
}
