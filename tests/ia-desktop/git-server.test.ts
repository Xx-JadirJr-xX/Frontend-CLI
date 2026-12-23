import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createBranch, fetchAll, pull, push, switchBranch } from '@tools/ia-desktop/main/workspace/actions';
import { overview } from '@tools/ia-desktop/main/workspace/history';
import { TestRepo } from './repo';

let repo: TestRepo;
beforeEach(() => {
  repo = TestRepo.create();
});
afterEach(() => repo.remove());

describe('servidor', () => {
  it('baixa, envia e cria a branch no servidor', async () => {
    const colleague = repo.publish();
    colleague.commit('do colega', { 'c.txt': 'c\n' });
    colleague.git('push', '-q');
    await fetchAll(repo.dir);
    expect((await overview(repo.dir))!.branches.find(({ current }) => current)).toMatchObject({ behind: 1 });
    await pull(repo.dir);
    expect(repo.read('c.txt')).toBe('c\n');

    await createBranch(repo.dir, 'nova', repo.head(), true);
    repo.commit('na nova');
    await push(repo.dir);
    expect((await overview(repo.dir))!.branches.find(({ current }) => current)).toMatchObject({ upstream: 'origin/nova', ahead: 0 });

    // A branch that exists only on the server becomes a local one that follows it.
    await fetchAll(colleague.dir);
    await switchBranch(colleague.dir, 'origin/nova', true);
    expect((await overview(colleague.dir))!.branches.find(({ current }) => current)).toMatchObject({ name: 'nova', upstream: 'origin/nova' });
  });

  it('não força nada quando os dois lados mudaram', async () => {
    const colleague = repo.publish();
    colleague.commit('do colega');
    colleague.git('push', '-q');
    const mine = repo.commit('meu');
    expect(await push(repo.dir)).toBe(false);
    expect(await pull(repo.dir)).toBe(false);
    expect(repo.head()).toBe(mine);
  });

  it('publicar uma branch que já existe no servidor abre caminho para o pull', async () => {
    const colleague = repo.publish();
    colleague.git('switch', '-qc', 'tema');
    colleague.commit('da colega', { 'c.txt': 'c\n' });
    colleague.git('push', '-q', '-u', 'origin', 'tema');
    await createBranch(repo.dir, 'tema', repo.head(), true);
    repo.commit('meu');
    expect(await push(repo.dir)).toBe(false);
    expect((await overview(repo.dir))!.branches.find(({ current }) => current)).toMatchObject({ upstream: 'origin/tema', ahead: 1, behind: 1 });
    expect(await pull(repo.dir)).toBe(false);
  });

  it('não confunde uma branch do servidor com outra local de mesmo nome', async () => {
    repo.publish();
    repo.git('push', '-q', 'origin', 'main:refs/heads/tema');
    await fetchAll(repo.dir);
    await createBranch(repo.dir, 'tema', repo.head(), false);
    await expect(switchBranch(repo.dir, 'origin/tema', true)).rejects.toThrow('não segue nenhuma do servidor');
    expect((await overview(repo.dir))!.branch).toBe('main');
  });

  it('envia a branch certa quando uma tag tem o mesmo nome', async () => {
    const colleague = repo.publish();
    repo.git('tag', 'main');
    repo.commit('novo');
    await push(repo.dir);
    await pull(colleague.dir);
    expect(colleague.git('log', '-1', '--format=%s')).toBe('novo');
  });

  it('não substitui um arquivo ignorado no pull', async () => {
    repo.commit('ignora', { '.gitignore': '.env\n' });
    const colleague = repo.publish();
    colleague.write('.env', 'do colega');
    colleague.git('add', '-f', '.env');
    colleague.git('commit', '-qm', 'env');
    colleague.git('push', '-q');
    repo.write('.env', 'meu');
    await expect(pull(repo.dir)).rejects.toThrow('só existem no projeto: .env');
    expect(repo.read('.env')).toBe('meu');
  });

  it('explica quando não há servidor', async () => {
    await expect(push(repo.dir)).rejects.toThrow('não tem um servidor');
  });
});
