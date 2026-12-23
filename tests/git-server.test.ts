import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createBranch, fetchAll, pull, push, switchBranch } from '../src/main/workspace/actions';
import { overview } from '../src/main/workspace/history';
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
    await expect(push(repo.dir)).rejects.toThrow('ainda não baixou');
    await expect(pull(repo.dir)).rejects.toThrow('caminhos diferentes');
    expect(repo.head()).toBe(mine);
  });

  it('explica quando não há servidor', async () => {
    await expect(push(repo.dir)).rejects.toThrow('não tem um servidor');
  });
});
