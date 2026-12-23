import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { canIsolate, commitAll, countPendingCommits, createWorktree, listIgnored, mergeWorktree, removeWorktree } from '@tools/ia-desktop/main/workspace/worktrees';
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

describe('worktrees: remoção e recusas', () => {
  it('só apaga o que não faz falta', async () => {
    const worktree = await create();
    const { cwd } = worktree;
    write(cwd, 'novo.txt', 'x');
    await expect(removeWorktree(worktree)).rejects.toThrow('sem commit');
    expect(existsSync(join(cwd, 'novo.txt'))).toBe(true);
    await commitAll(cwd, 'Novo');
    // Not merged: the folder goes, the branch with the commit stays.
    expect(await removeWorktree(worktree)).toEqual({ branchKept: true });
    expect(existsSync(worktree.path)).toBe(false);
    expect(git(repo, 'show', `${worktree.branch}:novo.txt`)).toBe('x');

    const other = await create('Outra');
    expect(await removeWorktree(other)).toEqual({ branchKept: false });
    expect(git(repo, 'branch', '--list', other.branch)).toBe('');
  });

  it('não deixa commits para trás quando a cópia mudou de branch', async () => {
    const worktree = await create();
    git(worktree.cwd, 'switch', '-q', '--detach');
    write(worktree.cwd, 'solto.txt', 'x');
    await commitAll(worktree.cwd, 'Solto');
    expect(await countPendingCommits(worktree)).toBe(0);
    await expect(mergeWorktree(worktree)).rejects.toThrow('nenhuma branch');
    await expect(removeWorktree(worktree)).rejects.toThrow('seriam perdidos');
    git(worktree.cwd, 'switch', '-qc', 'salvos');
    expect(await removeWorktree(worktree)).toEqual({ branchKept: false });
    expect(git(repo, 'show', 'salvos:solto.txt')).toBe('x');
  });

  it('avisa sobre os arquivos ignorados que seriam apagados', async () => {
    write(repo, '.gitignore', '.env\nnode_modules/\n');
    git(repo, 'add', '-A');
    git(repo, 'commit', '-qm', 'ignora');
    const worktree = await create();
    expect(await listIgnored(worktree)).toEqual([]);
    write(worktree.cwd, '.env', 'x');
    mkdirSync(join(worktree.cwd, 'node_modules'));
    write(worktree.cwd, 'node_modules/a.js', '');
    expect(await listIgnored(worktree)).toEqual(['.env', 'node_modules/']);
  });

  it('recusa uma subpasta que ainda não tem commit, sem deixar restos', async () => {
    mkdirSync(join(repo, 'nova'));
    write(repo, 'nova/x.txt', 'x');
    await expect(create('x', join(repo, 'nova'))).rejects.toThrow('não existe no último commit');
    expect(git(repo, 'worktree', 'list').split('\n')).toHaveLength(1);
    expect(git(repo, 'branch', '--list', 'ia-desktop/*')).toBe('');
  });

  it('termina a remoção quando um programa ainda prende a pasta', async () => {
    const { cwd, path, ...rest } = await create();
    const holder = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 1500)'], { cwd, stdio: 'ignore' });
    await new Promise((done) => holder.once('spawn', done));
    expect(await removeWorktree({ cwd, path, ...rest })).toEqual({ branchKept: false });
    expect(existsSync(path)).toBe(false);
  });

  it('exige um repositório com pelo menos um commit', async () => {
    const empty = join(dir, 'vazio');
    mkdirSync(empty);
    expect(await canIsolate(empty)).toBe(false);
    git(empty, 'init', '-q');
    expect(await canIsolate(empty)).toBe(false);
    expect(await canIsolate(repo)).toBe(true);
  });
});
