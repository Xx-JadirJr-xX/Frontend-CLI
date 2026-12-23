import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { canIsolate, commitAll, countPendingCommits, createWorktree, listIgnored, mergeWorktree, removeWorktree, slug } from '../src/main/workspace/worktrees';

let dir: string;
let repo: string;
const git = (cwd: string, ...args: string[]) => execFileSync('git', args, { cwd, stdio: 'pipe' }).toString().trim();
const write = (cwd: string, path: string, text: string) => writeFileSync(join(cwd, path), text);

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'dueto-wt-'));
  repo = join(dir, 'loja');
  mkdirSync(join(repo, 'web'), { recursive: true });
  git(repo, 'init', '-q', '-b', 'main');
  for (const [key, value] of [['user.name', 't'], ['user.email', 't@t'], ['core.autocrlf', 'false']]) git(repo, 'config', key!, value!);
  write(repo, 'a.txt', 'um\n');
  write(repo, 'web/b.txt', 'b\n');
  git(repo, 'add', '-A');
  git(repo, 'commit', '-qm', 'início');
});
afterEach(() => rmSync(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }));

const create = (title = 'Corrigir frete', project = repo) => createWorktree(project, title, join(dir, 'copias'));

describe('worktrees', () => {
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
    expect(git(repo, 'branch', '--list', 'dueto/*')).toBe('');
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
