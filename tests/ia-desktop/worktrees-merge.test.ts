import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { commitAll, countPendingCommits, createWorktree, mergeWorktree, slug } from '@tools/ia-desktop/main/workspace/worktrees';
import { TestRepo } from './repo';

let dir: string;
let repo: string;
const git = (cwd: string, ...args: string[]) => execFileSync('git', args, { cwd, stdio: 'pipe' }).toString().trim();
const write = (cwd: string, path: string, text: string) => writeFileSync(join(cwd, path), text);

beforeEach(() => {
  const copy = TestRepo.copy('loja', (template) => {
    template.init();
    template.commit('início', { 'a.txt': 'um\n', 'web/b.txt': 'b\n' });
  });
  repo = copy.dir;
  dir = dirname(repo);
});
afterEach(() => rmSync(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }));

const create = (title = 'Corrigir frete', project = repo) => createWorktree(project, title, join(dir, 'copias'));

describe('worktrees: criação e integração', () => {
  it('gera nomes curtos e válidos para branch e pasta', () => {
    expect(slug('Corrigir cálculo do frete / ação!')).toBe('corrigir-calculo-do-fret');
    expect(slug('???')).toBe('tarefa');
  });

  it('duas conversas alteram o mesmo arquivo sem se atrapalhar', async () => {
    const [first, second] = await Promise.all([create('Um'), create('Dois')]);
    write(first.cwd, 'a.txt', 'primeira\n');
    write(second.cwd, 'a.txt', 'segunda\n');
    expect(readFileSync(join(repo, 'a.txt'), 'utf8')).toBe('um\n');
    expect(first).toMatchObject({ base: 'main', project: repo });

    await commitAll(first.cwd, 'Primeira');
    await commitAll(second.cwd, 'Segunda');
    expect(await countPendingCommits(first)).toBe(1);
    await mergeWorktree(first);
    expect(await countPendingCommits(first)).toBe(0);
    expect(readFileSync(join(repo, 'a.txt'), 'utf8')).toBe('primeira\n');

    // The second one conflicts: the project goes back to how it was.
    await expect(mergeWorktree(second)).rejects.toThrow('conflito em: a.txt');
    expect(git(repo, 'status', '--porcelain')).toBe('');
    expect(readFileSync(join(repo, 'a.txt'), 'utf8')).toBe('primeira\n');
  });

  it('mantém a subpasta escolhida', async () => {
    const { cwd } = await create('x', join(repo, 'web'));
    expect(existsSync(join(cwd, 'b.txt'))).toBe(true);
  });

  it('não integra trabalho sem commit nem em outra branch', async () => {
    const worktree = await create();
    const { cwd } = worktree;
    write(cwd, 'novo.txt', 'x');
    await expect(mergeWorktree(worktree)).rejects.toThrow('sem commit nesta conversa');
    await commitAll(cwd, 'Novo');
    write(repo, 'a.txt', 'mexido\n');
    await expect(mergeWorktree(worktree)).rejects.toThrow('O projeto tem alterações');
    git(repo, 'checkout', '-q', '--', 'a.txt');
    git(repo, 'switch', '-qc', 'outra');
    await expect(mergeWorktree(worktree)).rejects.toThrow('Mude para "main"');
  });

  it.each(['avanço direto', 'integração com commits dos dois lados'])('nunca substitui um arquivo ignorado do projeto: %s', async (kind) => {
    write(repo, '.gitignore', '.env\n');
    git(repo, 'add', '-A');
    git(repo, 'commit', '-qm', 'ignora');
    write(repo, '.env', 'SEGREDO=local');
    const worktree = await create();
    write(worktree.cwd, '.env', 'SEGREDO=do agente');
    git(worktree.cwd, 'add', '-f', '.env');
    git(worktree.cwd, 'commit', '-qm', 'env');
    if (kind !== 'avanço direto') {
      write(repo, 'a.txt', 'outro\n');
      git(repo, 'commit', '-qam', 'outro');
    }
    await expect(mergeWorktree(worktree)).rejects.toThrow('só existem no projeto: .env');
    expect(readFileSync(join(repo, '.env'), 'utf8')).toBe('SEGREDO=local');
  });
});
