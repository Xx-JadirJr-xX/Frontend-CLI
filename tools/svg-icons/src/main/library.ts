import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { toDrawing } from '@tool/shared/svg/write';
import type { CreateRequest, Creation, Drawing, DrawingContent, DrawingSummary, Step } from '@tool/shared/drawing';

/** Each entry upgrades the schema by one version. Never edit one that has shipped. */
const MIGRATIONS = [
  `CREATE TABLE creations (id TEXT PRIMARY KEY, request TEXT NOT NULL, created_at INTEGER NOT NULL);
   CREATE TABLE drawings (
     id TEXT PRIMARY KEY,
     creation TEXT REFERENCES creations(id) ON DELETE SET NULL,
     kept INTEGER NOT NULL,
     name TEXT NOT NULL,
     prompt TEXT,
     search TEXT NOT NULL,
     svg TEXT NOT NULL,
     steps TEXT NOT NULL,
     at INTEGER NOT NULL,
     code TEXT,
     created_at INTEGER NOT NULL,
     updated_at INTEGER NOT NULL
   );
   CREATE INDEX drawings_creation ON drawings (creation);
   CREATE INDEX drawings_updated ON drawings (kept, updated_at);`,
];

/** So "chamine" finds "Chaminé". */
const plain = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

interface NewDrawing {
  name: string;
  svg: string;
  prompt: string | null;
  creation?: string;
  kept: boolean;
  /** How it came, as the first step says. */
  label: string;
}

type Row = Record<string, unknown>;

const summaryOf = (row: Row): DrawingSummary => ({ id: String(row.id), name: String(row.name), svg: String(row.svg), kept: row.kept === 1, updatedAt: Number(row.updated_at) });

/** Every step has to be a drawing, or going back to it would fail. Those already kept were checked when they came. */
export function checkSteps(content: DrawingContent, kept: Step[]): DrawingContent {
  const known = new Set(kept.map(({ svg }) => svg));
  return { ...content, steps: content.steps.map((step) => (known.has(step.svg) ? step : { ...step, svg: toDrawing(step.svg).svg })) };
}

/** Everything that was drawn, with the steps to undo it. */
export class Library {
  private readonly db: DatabaseSync;
  private last = 0;

  constructor(file: string) {
    this.db = new DatabaseSync(file);
    this.db.exec('PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 3000; PRAGMA foreign_keys = ON;');
    const { user_version: version } = this.db.prepare('PRAGMA user_version').get() as { user_version: number };
    MIGRATIONS.slice(version).forEach((sql, index) => this.db.exec(`BEGIN; ${sql} PRAGMA user_version = ${version + index + 1}; COMMIT;`));
  }

  /** Always later than the one before, so what was changed last comes first even within a millisecond. */
  private now(): number {
    this.last = Math.max(Date.now(), this.last + 1);
    return this.last;
  }

  addCreation(request: CreateRequest): { id: string; createdAt: number } {
    const creation = { id: randomUUID(), createdAt: this.now() };
    this.db.prepare('INSERT INTO creations VALUES (?, ?, ?)').run(creation.id, JSON.stringify(request), creation.createdAt);
    return creation;
  }

  creations(limit: number): { creations: Creation[]; total: number } {
    const drawings = this.db.prepare('SELECT id, name, svg, kept, updated_at FROM drawings WHERE creation = ? ORDER BY created_at');
    const { total } = this.db.prepare('SELECT COUNT(*) AS total FROM creations').get() as { total: number };
    const creations = this.db
      .prepare('SELECT * FROM creations ORDER BY created_at DESC LIMIT ?')
      .all(limit)
      .map((row) => ({ id: String(row.id), request: JSON.parse(String(row.request)) as CreateRequest, createdAt: Number(row.created_at), drawings: drawings.all(String(row.id)).map(summaryOf) }));
    return { creations, total };
  }

  /** What is in the library stays there. */
  removeCreation(id: string): void {
    this.db.exec('BEGIN');
    try {
      this.db.prepare('DELETE FROM drawings WHERE creation = ? AND kept = 0').run(id);
      this.db.prepare('DELETE FROM creations WHERE id = ?').run(id);
      this.db.exec('COMMIT');
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  add({ name, svg, prompt, creation, kept, label }: NewDrawing): DrawingSummary {
    const now = this.now();
    const id = randomUUID();
    const steps: Step[] = [{ svg, label }];
    this.db
      .prepare('INSERT INTO drawings VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, NULL, ?, ?)')
      .run(id, creation ?? null, kept ? 1 : 0, name, prompt, plain(`${name} ${prompt ?? ''}`), svg, JSON.stringify(steps), now, now);
    return { id, name, svg, kept, updatedAt: now };
  }

  list(query: string, limit: number): { drawings: DrawingSummary[]; total: number } {
    const words = plain(query).split(/\s+/).filter(Boolean);
    const where = ['kept = 1', ...words.map(() => 'instr(search, ?) > 0')].join(' AND ');
    const { total } = this.db.prepare(`SELECT COUNT(*) AS total FROM drawings WHERE ${where}`).get(...words) as { total: number };
    const rows = this.db.prepare(`SELECT id, name, svg, kept, updated_at FROM drawings WHERE ${where} ORDER BY updated_at DESC LIMIT ?`).all(...words, limit);
    return { drawings: rows.map(summaryOf), total };
  }

  private row(id: string): Row {
    const row = this.db.prepare('SELECT * FROM drawings WHERE id = ?').get(id);
    if (!row) throw new Error('Este desenho não existe mais.');
    return row;
  }

  get(id: string): Drawing {
    const row = this.row(id);
    return {
      id,
      name: String(row.name),
      prompt: row.prompt === null ? null : String(row.prompt),
      steps: JSON.parse(String(row.steps)) as Step[],
      at: Number(row.at),
      code: row.code === null ? null : String(row.code),
    };
  }

  keep(id: string): void {
    this.db.prepare('UPDATE drawings SET kept = 1, updated_at = ? WHERE id = ? AND kept = 0').run(this.now(), id);
  }

  save(id: string, { name, steps, at, code }: DrawingContent): void {
    const { prompt } = this.row(id);
    this.db
      .prepare('UPDATE drawings SET name = ?, search = ?, svg = ?, steps = ?, at = ?, code = ?, updated_at = ? WHERE id = ?')
      .run(name, plain(`${name} ${prompt === null ? '' : String(prompt)}`), steps[at]!.svg, JSON.stringify(steps), at, code, this.now(), id);
  }

  remove(id: string): void {
    this.db.prepare('DELETE FROM drawings WHERE id = ?').run(id);
  }

  close(): void {
    this.db.close();
  }
}
