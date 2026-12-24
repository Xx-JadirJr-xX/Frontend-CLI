import { chmodSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { commitFiles } from '@tool/main/workspace/actions';
import { TestRepo } from './repo';

let repo: TestRepo;
beforeEach(() => {
  repo = TestRepo.create();
});
afterEach(() => repo.remove());

const file = (path: string, from: string | null = null) => ({ path, from });
const inLast = () => repo.git('show', '--name-status', '--format=', '-M', 'HEAD').split('\n').map((line) => line.replaceAll('\t', ' '));

describe('commit de arquivos escolhidos', () => {
  it('leva só os escolhidos e preserva o resto, inclusive o que já estava preparado', async () => {
    repo.write('a.txt', 'A\n');
    repo.write('b.txt', 'B\n');
    repo.write('pasta nova/ção [1].txt', 'novo\n');
    repo.git('add', 'b.txt');
    await commitFiles(repo.dir, 'só estes', [file('a.txt'), file('pasta nova/ção [1].txt')]);
    expect(repo.git('-c', 'core.quotepath=false', 'show', '--name-only', '--format=%s', 'HEAD').split('\n').filter(Boolean)).toEqual(['só estes', 'a.txt', 'pasta nova/ção [1].txt']);
    expect(repo.git('status', '--porcelain')).toBe('M  b.txt');
  });

  it('aceita exclusões, renomeações e arquivos já removidos do índice', async () => {
    rmSync(join(repo.dir, 'a.txt'));
    await commitFiles(repo.dir, 'sem a', [file('a.txt')]);
    expect(inLast()).toEqual(['D a.txt']);
    repo.git('mv', 'b.txt', 'c.txt');
    await commitFiles(repo.dir, 'renomeia', [file('c.txt', 'b.txt')]);
    expect(inLast()).toEqual(['R100 b.txt c.txt']);
    repo.git('rm', '-q', 'c.txt');
    await commitFiles(repo.dir, 'sem c', [file('c.txt')]);
    expect(inLast()).toEqual(['D c.txt']);
    expect(repo.git('status', '--porcelain')).toBe('');
  });

  it('quando um hook recusa, devolve o que estava preparado', async () => {
    repo.write('a.txt', 'preparado\n');
    repo.git('add', 'a.txt');
    repo.write('a.txt', 'preparado\ne mais\n');
    repo.write('novo.txt', 'x');
    repo.write('.git/hooks/pre-commit', '#!/bin/sh\necho reprovado >&2\nexit 1\n');
    chmodSync(join(repo.dir, '.git/hooks/pre-commit'), 0o755);
    const before = repo.git('status', '--porcelain');
    await expect(commitFiles(repo.dir, 'x', [file('a.txt'), file('novo.txt')])).rejects.toThrow('reprovado');
    expect(repo.git('status', '--porcelain')).toBe(before);
    expect(repo.git('show', ':a.txt')).toBe('preparado');
  });

  it('exige uma escolha', async () => {
    await expect(commitFiles(repo.dir, 'x', [])).rejects.toThrow('Escolha');
  });
});
