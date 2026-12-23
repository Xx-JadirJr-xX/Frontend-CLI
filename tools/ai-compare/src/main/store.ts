import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import type { Attachment } from '@platform/shared/session';
import { titleOf, type Answer, type AnswerFacts, type Comparison, type Draft, type Judgement, type Kind, type Summary, type Verdict } from '@tool/shared/comparison';

/** Each entry upgrades the schema by one version. Never edit one that has shipped. */
const MIGRATIONS = [
  `CREATE TABLE comparisons (
     id TEXT PRIMARY KEY,
     created_at INTEGER NOT NULL,
     prompt TEXT NOT NULL,
     kind TEXT NOT NULL,
     attachments TEXT NOT NULL,
     winner TEXT,
     note TEXT NOT NULL DEFAULT ''
   );
   CREATE TABLE answers (
     id TEXT PRIMARY KEY,
     comparison TEXT NOT NULL REFERENCES comparisons ON DELETE CASCADE,
     position INTEGER NOT NULL,
     provider TEXT NOT NULL,
     model TEXT,
     model_name TEXT NOT NULL,
     effort TEXT,
     status TEXT NOT NULL,
     text TEXT NOT NULL,
     error TEXT,
     input INTEGER,
     cached INTEGER,
     output INTEGER,
     cost_usd REAL,
     took INTEGER,
     first_word INTEGER
   );
   CREATE INDEX answers_of ON answers (comparison, position);
   CREATE TABLE judgements (
     id TEXT PRIMARY KEY,
     comparison TEXT NOT NULL REFERENCES comparisons ON DELETE CASCADE,
     at INTEGER NOT NULL,
     content TEXT NOT NULL
   );
   CREATE INDEX judgements_of ON judgements (comparison, at);
   CREATE TABLE draft (id INTEGER PRIMARY KEY CHECK (id = 1), content TEXT NOT NULL);`,
];

type Row = Record<string, unknown>;

/** Without accents or capitals, so what is searched does not have to match them. */
const plain = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

function factsOf(row: Row): AnswerFacts {
  return {
    id: row.id as string,
    provider: row.provider as AnswerFacts['provider'],
    model: row.model as string | null,
    modelName: row.model_name as string,
    effort: row.effort as string | null,
    status: row.status as AnswerFacts['status'],
    error: row.error as string | null,
    spent: row.output === null ? null : { input: row.input as number, cached: row.cached as number, output: row.output as number, costUsd: row.cost_usd as number | null },
    took: row.took as number | null,
    firstWord: row.first_word as number | null,
  };
}

/** The history of comparisons. */
export class Store {
  private readonly db: DatabaseSync;

  constructor(file: string) {
    this.db = new DatabaseSync(file);
    this.db.exec('PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 3000; PRAGMA foreign_keys = ON;');
    this.db.function('plain', { deterministic: true }, (text: SQLInputValue) => plain(String(text)));
    const { user_version: version } = this.db.prepare('PRAGMA user_version').get() as { user_version: number };
    MIGRATIONS.slice(version).forEach((sql, index) => {
      this.db.exec(`BEGIN; ${sql} PRAGMA user_version = ${version + index + 1}; COMMIT;`);
    });
    // Whatever was running when the program went down has nobody to finish it.
    this.db.exec("UPDATE answers SET status = 'stopped' WHERE status = 'running'");
  }

  add({ id, createdAt, prompt, kind, attachments, answers, verdict }: Comparison): void {
    this.db.exec('BEGIN');
    try {
      this.db.prepare('INSERT INTO comparisons VALUES (?, ?, ?, ?, ?, ?, ?)').run(id, createdAt, prompt, kind, JSON.stringify(attachments), verdict.winner, verdict.note);
      const insert = this.db.prepare('INSERT INTO answers (id, comparison, position, provider, model, model_name, effort, status, text) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)');
      answers.forEach((answer, position) => insert.run(answer.id, id, position, answer.provider, answer.model, answer.modelName, answer.effort, answer.status, answer.text));
      this.db.exec('COMMIT');
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  /** What changes while an answer comes in. Who it is from never does. */
  saveAnswer({ id, status, text, error, spent, took, firstWord }: Answer): void {
    this.db
      .prepare('UPDATE answers SET status = ?, text = ?, error = ?, input = ?, cached = ?, output = ?, cost_usd = ?, took = ?, first_word = ? WHERE id = ?')
      .run(status, text, error, spent?.input ?? null, spent?.cached ?? null, spent?.output ?? null, spent?.costUsd ?? null, took, firstWord, id);
  }

  get(id: string): Comparison {
    const row = this.db.prepare('SELECT * FROM comparisons WHERE id = ?').get(id);
    if (!row) throw new Error('Esta comparação não existe mais.');
    return {
      id,
      createdAt: row.created_at as number,
      prompt: row.prompt as string,
      kind: row.kind as Kind,
      attachments: JSON.parse(row.attachments as string) as Attachment[],
      verdict: { winner: row.winner as string | null, note: row.note as string },
      answers: this.db.prepare('SELECT * FROM answers WHERE comparison = ? ORDER BY position').all(id).map((answer) => ({ ...factsOf(answer), text: answer.text as string })),
      judgements: this.db.prepare('SELECT content FROM judgements WHERE comparison = ? ORDER BY at').all(id).map(({ content }) => JSON.parse(content as string) as Judgement),
    };
  }

  /** The latest ones first. */
  list(): Summary[] {
    const answers = new Map<string, AnswerFacts[]>();
    for (const row of this.db.prepare('SELECT id, comparison, provider, model, model_name, effort, status, error, input, cached, output, cost_usd, took, first_word FROM answers ORDER BY position').all()) {
      const id = row.comparison as string;
      answers.set(id, [...(answers.get(id) ?? []), factsOf(row)]);
    }
    // In order, so the last judge is the one that stays.
    const judged = new Map(this.db.prepare("SELECT comparison, content ->> 'best' AS best FROM judgements ORDER BY at").all().map(({ comparison, best }) => [comparison as string, best as string | null]));
    return this.db.prepare('SELECT id, created_at, substr(prompt, 1, 2000) AS prompt, kind, winner FROM comparisons ORDER BY created_at DESC, rowid DESC').all().map((row) => {
      const id = row.id as string;
      return {
        id,
        createdAt: row.created_at as number,
        title: titleOf(row.prompt as string),
        kind: row.kind as Kind,
        winner: row.winner as string | null,
        ...(judged.has(id) && { judged: judged.get(id)! }),
        answers: answers.get(id) ?? [],
      };
    });
  }

  search(text: string): string[] {
    const pattern = `%${plain(text).replace(/[\\%_]/g, '\\$&')}%`;
    return this.db
      .prepare(
        `SELECT id FROM comparisons WHERE plain(prompt || char(10) || note) LIKE ?1 ESCAPE '\\'
         UNION SELECT comparison FROM answers WHERE plain(model_name || char(10) || text) LIKE ?1 ESCAPE '\\'`,
      )
      .all(pattern)
      .map(({ id }) => id as string);
  }

  setKind(id: string, kind: Kind): void {
    this.db.prepare('UPDATE comparisons SET kind = ? WHERE id = ?').run(kind, id);
  }

  setVerdict(id: string, { winner, note }: Verdict): void {
    this.db.prepare('UPDATE comparisons SET winner = ?, note = ? WHERE id = ?').run(winner, note, id);
  }

  addJudgement(comparison: string, judgement: Judgement): void {
    this.db.prepare('INSERT INTO judgements VALUES (?, ?, ?, ?)').run(judgement.id, comparison, judgement.at, JSON.stringify(judgement));
  }

  remove(id: string): void {
    this.db.prepare('DELETE FROM comparisons WHERE id = ?').run(id);
  }

  draft(): Draft | null {
    const row = this.db.prepare('SELECT content FROM draft').get();
    return row ? (JSON.parse(row.content as string) as Draft) : null;
  }

  saveDraft(draft: Draft): void {
    this.db.prepare('INSERT OR REPLACE INTO draft VALUES (1, ?)').run(JSON.stringify(draft));
  }

  /** Every file that a comparison or the draft still needs. */
  filesInUse(): Set<string> {
    const lists = this.db.prepare('SELECT attachments FROM comparisons').all().map((row) => JSON.parse(row.attachments as string) as Attachment[]);
    return new Set([...lists.flat(), ...(this.draft()?.attachments ?? [])].map(({ path }) => path));
  }

  close(): void {
    this.db.close();
  }
}
