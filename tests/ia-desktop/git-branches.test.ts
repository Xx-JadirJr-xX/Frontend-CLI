import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createBranch, deleteBranch, switchBranch } from '@tools/ia-desktop/main/workspace/actions';
import { overview } from '@tools/ia-desktop/main/workspace/history';
import { TestRepo } from './repo';

let repo: TestRepo;
let first: string;
beforeEach(() => {
  repo = TestRepo.create();
  first = repo.head();
});
afterEach(() => repo.remove());

describe('branches', () => {
  it('cria a partir de qualquer commit e troca', async () => {
    repo.commit('dois');
    await createBranch(repo.dir, 'antiga', first, true);
    expect(repo.git('rev-parse', '--abbrev-ref', 'HEAD')).toBe('antiga');
    expect(repo.head()).toBe(first);
    await switchBranch(repo.dir, 'main', false);
    expect((await overview(repo.dir))!.branch).toBe('main');
  });

  it('recusa nomes inválidos ou que pareçam opções', async () => {
    for (const name of ['a b', '--force', '-D', 'a..b', '@{-1}', '']) {
      await expect(createBranch(repo.dir, name, first, false), name).rejects.toThrow('não pode ser o nome');
    }
  });

  it('não perde alterações ao trocar', async () => {
    await createBranch(repo.dir, 'outra', first, true);
    repo.commit('muda', { 'a.txt': 'outra\n' });
    await switchBranch(repo.dir, 'main', false);
    repo.write('a.txt', 'sem commit\n');
    await expect(switchBranch(repo.dir, 'outra', false)).rejects.toThrow('overwritten');
    expect(repo.read('a.txt')).toBe('sem commit\n');
  });

  it('não substitui um arquivo ignorado ao trocar, nem em uma branch do servidor', async () => {
    repo.commit('ignora', { '.gitignore': '.env\n' });
    repo.git('switch', '-qc', 'com-env');
    repo.write('.env', 'da branch');
    repo.git('add', '-f', '.env');
    repo.git('commit', '-qm', 'env');
    repo.git('switch', '-q', 'main');
    repo.write('.env', 'meu');
    await expect(switchBranch(repo.dir, 'com-env', false)).rejects.toThrow('só existem no projeto: .env');
    await expect(createBranch(repo.dir, 'nova', repo.git('rev-parse', 'com-env'), true)).rejects.toThrow('.env');
    expect(repo.read('.env')).toBe('meu');
  });

  it('aceita uma troca que só muda maiúsculas no nome de um arquivo', async () => {
    repo.git('switch', '-qc', 'maiuscula');
    repo.git('mv', 'a.txt', 'A.txt');
    repo.commit('renomeia');
    await switchBranch(repo.dir, 'main', false);
    await switchBranch(repo.dir, 'maiuscula', false);
    expect(repo.git('ls-files')).toContain('A.txt');
  });

  it('avisa antes de apagar commits que só existem ali', async () => {
    await createBranch(repo.dir, 'solta', first, true);
    repo.commit('único');
    await switchBranch(repo.dir, 'main', false);
    expect(await deleteBranch(repo.dir, 'solta', false)).toBe(false);
    expect(repo.git('branch', '--list', 'solta')).not.toBe('');
    expect(await deleteBranch(repo.dir, 'solta', true)).toBe(true);
    await expect(deleteBranch(repo.dir, 'main', true)).rejects.toThrow();
  });
});
