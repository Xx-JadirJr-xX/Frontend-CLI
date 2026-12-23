import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { dialog, type BrowserWindow } from 'electron';

/** Each entry upgrades the schema by one version. Never edit one that has shipped. */
const MIGRATIONS = [`CREATE TABLE folders (key TEXT PRIMARY KEY, path TEXT NOT NULL, trusted_at INTEGER NOT NULL, used_at INTEGER NOT NULL);`];

/** Windows paths are case-insensitive. */
export function folderKey(path: string): string {
  const trimmed = path.replace(/[\\/]+$/, '') || path;
  return process.platform === 'win32' ? trimmed.replaceAll('/', '\\').toLowerCase() : trimmed;
}

/** The project folders the user trusts. Trusting one in a tool counts for all of them. */
export class Folders {
  private readonly db: DatabaseSync;

  constructor(root: string) {
    this.db = new DatabaseSync(join(root, 'common.db'));
    // Several tools use this file at the same time.
    this.db.exec('PRAGMA busy_timeout = 3000; PRAGMA journal_mode = WAL; BEGIN IMMEDIATE;');
    const { user_version: version } = this.db.prepare('PRAGMA user_version').get() as { user_version: number };
    MIGRATIONS.slice(version).forEach((sql, index) => this.db.exec(`${sql} PRAGMA user_version = ${version + index + 1};`));
    this.db.exec('COMMIT;');
  }

  isTrusted(path: string): boolean {
    return this.db.prepare('SELECT 1 FROM folders WHERE key = ?').get(folderKey(path)) !== undefined;
  }

  /** `at` is when it was used. 0 keeps it out of the recent ones. */
  trust(path: string, at = Date.now()): void {
    this.db.prepare('INSERT INTO folders VALUES (?, ?, ?, ?) ON CONFLICT (key) DO UPDATE SET used_at = MAX(used_at, excluded.used_at)').run(folderKey(path), path, Date.now(), at);
  }

  /** The latest ones first. */
  recent(limit = 20): string[] {
    return this.db.prepare('SELECT path FROM folders WHERE used_at > 0 ORDER BY used_at DESC LIMIT ?').all(limit).map((row) => String(row.path));
  }

  close(): void {
    this.db.close();
  }
}

/**
 * The CLIs' own trust prompt does not appear when they run without a terminal.
 * A project can carry settings and hooks that execute commands, so the question
 * is asked here, in a native dialog the page cannot answer by itself.
 */
export async function confirmTrust(folders: Folders, window: BrowserWindow | null, cwd: string): Promise<boolean> {
  if (folders.isTrusted(cwd)) return true;
  const options = {
    type: 'warning' as const,
    title: 'Confiar nesta pasta?',
    message: 'Você confia nos arquivos desta pasta?',
    detail: `${cwd}\n\nAs ferramentas poderão ler esta pasta, e as configurações que existirem nela podem executar comandos. Continue apenas se conhecer a origem do projeto.`,
    buttons: ['Confiar e continuar', 'Cancelar'],
    defaultId: 1,
    cancelId: 1,
    noLink: true,
  };
  const { response } = await (window ? dialog.showMessageBox(window, options) : dialog.showMessageBox(options));
  if (response !== 0) return false;
  folders.trust(cwd);
  return true;
}

/** null when the user gives up on choosing or on trusting. */
export async function pickFolder(folders: Folders, window: BrowserWindow | null): Promise<string | null> {
  const options = { title: 'Escolher a pasta do projeto', properties: ['openDirectory' as const] };
  const { filePaths } = await (window ? dialog.showOpenDialog(window, options) : dialog.showOpenDialog(options));
  const [folder] = filePaths;
  if (!folder || !(await confirmTrust(folders, window, folder))) return null;
  folders.trust(folder);
  return folder;
}
