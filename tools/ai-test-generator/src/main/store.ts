import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { folderKey } from '@platform/main/folders';
import type { Outcome, Reference, Review, Scenario, ScenarioResult, ScenarioText } from '@tool/shared/scenario';
import type { Coverage, Proposal, Run, SuiteSummary, Target, TestResult } from '@tool/shared/suite';

/** Each entry upgrades the schema by one version. Never edit one that has shipped. */
const MIGRATIONS = [
  `CREATE TABLE projects (key TEXT PRIMARY KEY, path TEXT NOT NULL, next_number INTEGER NOT NULL DEFAULT 1, command TEXT NOT NULL DEFAULT '');
   CREATE TABLE suites (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     project TEXT NOT NULL REFERENCES projects (key),
     title TEXT NOT NULL,
     target TEXT NOT NULL,
     created_at INTEGER NOT NULL,
     proposal TEXT
   );
   CREATE INDEX suites_of ON suites (project);
   CREATE TABLE scenarios (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     suite INTEGER NOT NULL REFERENCES suites (id) ON DELETE CASCADE,
     number INTEGER NOT NULL,
     position INTEGER NOT NULL,
     content TEXT NOT NULL,
     review TEXT NOT NULL,
     origin TEXT NOT NULL,
     tests TEXT NOT NULL DEFAULT '[]',
     outcome TEXT,
     outcome_at INTEGER,
     message TEXT NOT NULL DEFAULT ''
   );
   CREATE INDEX scenarios_of ON scenarios (suite, position);
   CREATE TABLE runs (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     suite INTEGER NOT NULL REFERENCES suites (id) ON DELETE CASCADE,
     at INTEGER NOT NULL,
     command TEXT NOT NULL,
     code INTEGER,
     took INTEGER NOT NULL,
     output TEXT NOT NULL,
     tests TEXT
   );
   CREATE INDEX runs_of ON runs (suite, at);`,
];

/** The older ones are of no use, and each may have a long output. */
const KEPT_RUNS = 20;

/** Before the references are compared with the project. */
export interface StoredScenario extends Omit<Scenario, 'references'> {
  references: Reference[];
}

export interface StoredSuite {
  id: number;
  project: string;
  title: string;
  target: Target;
  createdAt: number;
  proposal: Proposal | null;
}

type Row = Record<string, unknown>;

function toScenario(row: Row): StoredScenario {
  const result: ScenarioResult | null = row.outcome ? { outcome: row.outcome as Outcome, at: Number(row.outcome_at), message: String(row.message) } : null;
  return {
    ...(JSON.parse(String(row.content)) as ScenarioText),
    id: Number(row.id),
    number: Number(row.number),
    review: row.review as Review,
    origin: row.origin as Scenario['origin'],
    tests: JSON.parse(String(row.tests)) as string[],
    result,
  };
}

/** The scenarios of every project. */
export class Store {
  private readonly db: DatabaseSync;

  constructor(file: string) {
    this.db = new DatabaseSync(file);
    this.db.exec('PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 3000; PRAGMA foreign_keys = ON;');
    const { user_version: version } = this.db.prepare('PRAGMA user_version').get() as { user_version: number };
    MIGRATIONS.slice(version).forEach((sql, index) => this.db.exec(`BEGIN; ${sql} PRAGMA user_version = ${version + index + 1}; COMMIT;`));
  }

  private all(sql: string, ...values: SQLInputValue[]): Row[] {
    return this.db.prepare(sql).all(...values);
  }

  private run(sql: string, ...values: SQLInputValue[]): number {
    return Number(this.db.prepare(sql).run(...values).lastInsertRowid);
  }

  private together<T>(work: () => T): T {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const result = work();
      this.db.exec('COMMIT');
      return result;
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  touchProject(path: string): void {
    this.run('INSERT INTO projects (key, path) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET path = excluded.path', folderKey(path), path);
  }

  /** What the user runs, or an empty text. */
  commandOf(path: string): string {
    return String(this.all('SELECT command FROM projects WHERE key = ?', folderKey(path))[0]?.command ?? '');
  }

  setCommand(path: string, command: string): void {
    this.run('UPDATE projects SET command = ? WHERE key = ?', command, folderKey(path));
  }

  createSuite(path: string, title: string, target: Target): number {
    return this.run('INSERT INTO suites (project, title, target, created_at) VALUES (?, ?, ?, ?)', folderKey(path), title, JSON.stringify(target), Date.now());
  }

  /** Fails when it is no longer there. */
  suite(id: number): StoredSuite {
    const [row] = this.all('SELECT suites.*, projects.path FROM suites JOIN projects ON projects.key = suites.project WHERE id = ?', id);
    if (!row) throw new Error('Este conjunto de cenários não existe mais.');
    return {
      id,
      project: String(row.path),
      title: String(row.title),
      target: JSON.parse(String(row.target)) as Target,
      createdAt: Number(row.created_at),
      proposal: row.proposal ? (JSON.parse(String(row.proposal)) as Proposal) : null,
    };
  }

  /** The latest ones first. */
  suitesOf(path: string): SuiteSummary[] {
    return this.all(
      `SELECT s.id, s.title, s.target, s.created_at, COUNT(c.id) AS scenarios, COALESCE(SUM(c.review = 'accepted'), 0) AS accepted,
              COALESCE(SUM(c.tests <> '[]'), 0) AS automated, COALESCE(SUM(c.outcome = 'failed'), 0) AS failed
       FROM suites s LEFT JOIN scenarios c ON c.suite = s.id WHERE s.project = ? GROUP BY s.id ORDER BY s.created_at DESC, s.id DESC`,
      folderKey(path),
    ).map((row) => ({
      id: Number(row.id),
      title: String(row.title),
      kind: (JSON.parse(String(row.target)) as Target).kind,
      createdAt: Number(row.created_at),
      scenarios: Number(row.scenarios),
      accepted: Number(row.accepted),
      automated: Number(row.automated),
      failed: Number(row.failed),
    }));
  }

  renameSuite(id: number, title: string): void {
    this.run('UPDATE suites SET title = ? WHERE id = ?', title, id);
  }

  deleteSuite(id: number): void {
    this.run('DELETE FROM suites WHERE id = ?', id);
  }

  setProposal(suite: number, proposal: Proposal | null): void {
    this.run('UPDATE suites SET proposal = ? WHERE id = ?', proposal && JSON.stringify(proposal), suite);
  }

  scenarios(suite: number): StoredScenario[] {
    return this.all('SELECT * FROM scenarios WHERE suite = ? ORDER BY position, id', suite).map(toScenario);
  }

  /** At the end of the list. Returns their ids. */
  addScenarios(suite: number, scenarios: ScenarioText[], origin: Scenario['origin'], review: Review = 'new'): number[] {
    return this.together(() => {
      const [row] = this.all('SELECT projects.key, next_number FROM suites JOIN projects ON projects.key = suites.project WHERE id = ?', suite);
      if (!row) throw new Error('Este conjunto de cenários não existe mais.');
      const first = Number(row.next_number);
      const last = Number(this.all('SELECT COALESCE(MAX(position), 0) AS last FROM scenarios WHERE suite = ?', suite)[0]!.last);
      this.run('UPDATE projects SET next_number = ? WHERE key = ?', first + scenarios.length, String(row.key));
      return scenarios.map((scenario, index) =>
        this.run('INSERT INTO scenarios (suite, number, position, content, review, origin) VALUES (?, ?, ?, ?, ?, ?)', suite, first + index, last + index + 1, JSON.stringify(scenario), review, origin),
      );
    });
  }

  /** The suite a scenario is in. Fails when it is no longer there. */
  suiteOf(scenario: number): StoredSuite {
    const [row] = this.all('SELECT suite FROM scenarios WHERE id = ?', scenario);
    if (!row) throw new Error('Este cenário não existe mais.');
    return this.suite(Number(row.suite));
  }

  saveScenario(id: number, scenario: ScenarioText): void {
    this.run('UPDATE scenarios SET content = ? WHERE id = ?', JSON.stringify(scenario), id);
  }

  review(ids: number[], review: Review): void {
    this.together(() => ids.forEach((id) => this.run('UPDATE scenarios SET review = ? WHERE id = ?', review, id)));
  }

  moveScenario(id: number, places: number): void {
    const list = this.scenarios(this.suiteOf(id).id).map((scenario) => scenario.id);
    const from = list.indexOf(id);
    list.splice(Math.max(0, Math.min(list.length - 1, from + places)), 0, ...list.splice(from, 1));
    this.together(() => list.forEach((scenario, index) => this.run('UPDATE scenarios SET position = ? WHERE id = ?', index + 1, scenario)));
  }

  deleteScenario(id: number): void {
    this.run('DELETE FROM scenarios WHERE id = ?', id);
  }

  /** Remembers which file has the test of each scenario, in the whole project: suites may share a file. */
  addTests(suite: number, path: string, numbers: number[]): void {
    const suites = this.suitesOf(this.suite(suite).project);
    this.together(() => {
      for (const { id, number, tests } of suites.flatMap((item) => this.scenarios(item.id))) {
        // A file that was written again may no longer have the test it had.
        const next = numbers.includes(number) ? [...new Set([...tests, path])] : tests.filter((test) => test !== path);
        if (next.length !== tests.length) this.run('UPDATE scenarios SET tests = ? WHERE id = ?', JSON.stringify(next), id);
      }
    });
  }

  addRun(suite: number, { at, command, code, took, output, tests }: Omit<Run, 'id'>): void {
    this.run('INSERT INTO runs (suite, at, command, code, took, output, tests) VALUES (?, ?, ?, ?, ?, ?, ?)', suite, at, command, code, took, output, tests && JSON.stringify(tests));
    this.run('DELETE FROM runs WHERE suite = ? AND id NOT IN (SELECT id FROM runs WHERE suite = ? ORDER BY id DESC LIMIT ?)', suite, suite, KEPT_RUNS);
  }

  /** The latest first. */
  runs(suite: number): Run[] {
    return this.all('SELECT * FROM runs WHERE suite = ? ORDER BY id DESC', suite).map((row) => ({
      id: Number(row.id),
      at: Number(row.at),
      command: String(row.command),
      code: row.code === null ? null : Number(row.code),
      took: Number(row.took),
      output: String(row.output),
      tests: row.tests ? (JSON.parse(String(row.tests)) as TestResult[]) : null,
    }));
  }

  /** The code of a scenario belongs to the project, so a run also counts for the other suites. */
  setResults(path: string, results: Map<number, { outcome: Outcome; message: string }>, at: number): void {
    this.together(() => {
      for (const [number, { outcome, message }] of results) {
        this.run('UPDATE scenarios SET outcome = ?, outcome_at = ?, message = ? WHERE number = ? AND suite IN (SELECT id FROM suites WHERE project = ?)', outcome, at, message, number, folderKey(path));
      }
    });
  }

  /** What there is for each file, by what the scenarios point to. Those the user rejected do not count. */
  coverage(path: string): Coverage[] {
    const files = new Map<string, Coverage>();
    for (const suite of this.suitesOf(path)) {
      for (const { review, references, tests, result } of this.scenarios(suite.id)) {
        if (review === 'rejected') continue;
        for (const file of new Set(references.flatMap((reference) => reference.file ?? []))) {
          const known = files.get(file) ?? { file, scenarios: 0, automated: 0, passed: 0, failed: 0 };
          files.set(file, {
            file,
            scenarios: known.scenarios + 1,
            automated: known.automated + Number(tests.length > 0),
            passed: known.passed + Number(result?.outcome === 'passed'),
            failed: known.failed + Number(result?.outcome === 'failed'),
          });
        }
      }
    }
    return [...files.values()].sort((a, b) => a.file.localeCompare(b.file));
  }

  close(): void {
    this.db.close();
  }
}
