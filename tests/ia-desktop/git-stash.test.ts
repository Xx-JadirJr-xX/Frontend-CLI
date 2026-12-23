import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { dropStash, restoreStash, saveStash } from '@tools/ia-desktop/main/workspace/actions';
import { overview } from '@tools/ia-desktop/main/workspace/history';
import { TestRepo } from './repo';

let repo: TestRepo;
beforeEach(() => {
  repo = TestRepo.create();
});
afterEach(() => repo.remove());

describe('alterações guardadas', () => {
  it('guarda arquivos novos e devolve a entrada certa', async () => {
    repo.write('a.txt', 'primeira\n');
    await saveStash(repo.dir, 'primeira');
    repo.write('novo.txt', 'segunda\n');
    await saveStash(repo.dir, '');
    expect(repo.git('status', '--porcelain')).toBe('');
    const { stashes } = (await overview(repo.dir))!;
    expect(stashes).toHaveLength(2);
    // By now the first one is number 1, not 0.
    await restoreStash(repo.dir, stashes[1]!.sha);
    expect(repo.read('a.txt')).toBe('primeira\n');
    expect(existsSync(join(repo.dir, 'novo.txt'))).toBe(false);
    await dropStash(repo.dir, stashes[0]!.sha);
    await expect(dropStash(repo.dir, stashes[0]!.sha)).rejects.toThrow('não existem mais');
    await expect(saveStash((repo.git('checkout', '-q', '.'), repo.dir), '')).rejects.toThrow('Não há alterações');
  });

  it('mantém a cópia guardada quando ela volta com conflito', async () => {
    repo.write('a.txt', 'guardada\n');
    await saveStash(repo.dir, 'x');
    repo.commit('outra', { 'a.txt': 'commitada\n' });
    const { stashes } = (await overview(repo.dir))!;
    await expect(restoreStash(repo.dir, stashes[0]!.sha)).rejects.toThrow('continuam guardadas');
    expect((await overview(repo.dir))!.stashes).toHaveLength(1);
  });
});
