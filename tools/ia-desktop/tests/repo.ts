import { execFileSync } from 'node:child_process';
import { appendFileSync, cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

/** Without the maintenance that Git leaves running after a commit, whose files come and go while the folder is copied. */
const IDENTITY = '[user]\n\tname = Teste\n\temail = t@t\n[core]\n\tautocrlf = false\n[maintenance]\n\tauto = false\n[gc]\n\tauto = 0\n';

/** Starting a program is slow on Windows, so every test starts from a copy of these. */
const templates = new Map<string, string>();
function template(name: string, build: (repo: TestRepo) => void): string {
  let dir = templates.get(name);
  if (!dir) {
    dir = mkdtempSync(join(tmpdir(), 'ia-desktop-git-modelo-'));
    templates.set(name, dir);
    build(new TestRepo(join(dir, 'repo')));
    process.on('exit', () => rmSync(dir!, { recursive: true, force: true }));
  }
  return dir;
}

/** A real repository in a temporary folder. */
export class TestRepo {
  constructor(readonly dir: string) {}

  /** On `main`, with `a.txt` and `b.txt` in its only commit. */
  static create(): TestRepo {
    return TestRepo.copy('commit', (repo) => {
      repo.init();
      repo.commit('início', { 'a.txt': 'a\n', 'b.txt': 'b\n' });
    });
  }

  static empty(): TestRepo {
    return TestRepo.copy('vazio', (repo) => repo.init());
  }

  /** Prepares a repository once and hands out copies of it. */
  static copy(name: string, build: (repo: TestRepo) => void): TestRepo {
    const dir = mkdtempSync(join(tmpdir(), 'ia-desktop-git-'));
    cpSync(template(name, build), dir, { recursive: true });
    return new TestRepo(join(dir, 'repo'));
  }

  init(): void {
    execFileSync('git', ['init', '-q', '-b', 'main', this.dir]);
    this.identify();
  }

  identify(): void {
    appendFileSync(join(this.dir, '.git', 'config'), IDENTITY);
  }

  /** The current commit, read without starting Git. */
  head(): string {
    const head = readFileSync(join(this.dir, '.git', 'HEAD'), 'utf8').trim();
    return head.startsWith('ref: ') ? readFileSync(join(this.dir, '.git', head.slice(5)), 'utf8').trim() : head;
  }

  git(...args: string[]): string {
    return execFileSync('git', args, { cwd: this.dir, stdio: 'pipe' }).toString().trim();
  }

  write(path: string, text: string): void {
    mkdirSync(dirname(join(this.dir, path)), { recursive: true });
    writeFileSync(join(this.dir, path), text);
  }

  read(path: string): string {
    return readFileSync(join(this.dir, path), 'utf8');
  }

  commit(message: string, files: Record<string, string> = {}): string {
    for (const [path, text] of Object.entries(files)) this.write(path, text);
    this.git('add', '-A');
    this.git('commit', '-q', '--allow-empty', '-m', message);
    return this.head();
  }

  /** Publishes to a bare repository and returns the clone of a second person. */
  publish(): TestRepo {
    const server = join(this.dir, '..', 'servidor.git');
    execFileSync('git', ['init', '-q', '--bare', '-b', 'main', server]);
    this.git('remote', 'add', 'origin', server);
    this.git('push', '-q', '-u', 'origin', 'main');
    execFileSync('git', ['clone', '-q', server, join(this.dir, '..', 'colega')], { stdio: 'pipe' });
    const colleague = new TestRepo(join(this.dir, '..', 'colega'));
    colleague.identify();
    return colleague;
  }

  remove(): void {
    rmSync(dirname(this.dir), { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
  }
}
