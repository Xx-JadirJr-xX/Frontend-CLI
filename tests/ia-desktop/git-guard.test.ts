import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { SessionSnapshot } from '@platform/shared/session';
import { RepositoryGuard } from '@tools/ia-desktop/main/sessions/guard';
import { TestRepo } from './repo';

let repo: TestRepo;
beforeEach(() => (repo = TestRepo.create()));
afterEach(() => repo.remove());

const agents = (...folders: string[]) => ({
  active: () => folders.map((cwd) => ({ provider: 'codex', title: 'Frete', cwd }) as unknown as SessionSnapshot),
});
const nothing = async () => 'feito';

describe('trava entre a IA e o Git', () => {
  it('vale para o repositório inteiro, inclusive a partir de uma subpasta', async () => {
    const guard = new RepositoryGuard();
    const sub = join(repo.dir, 'web');
    mkdirSync(sub);
    await expect(guard.exclusively(repo.dir, agents(sub), nothing)).rejects.toThrow('O Codex está trabalhando nesta pasta, em "Frete"');
    // A refusal does not leave the repository locked.
    await expect(guard.exclusively(repo.dir, agents(), nothing)).resolves.toBe('feito');
  });

  it('não atrapalha quem trabalha em uma cópia', async () => {
    const copy = join(repo.dir, '..', 'copia');
    repo.git('worktree', 'add', '-q', '-b', 'copia', copy);
    await expect(new RepositoryGuard().exclusively(repo.dir, agents(copy), nothing)).resolves.toBe('feito');
  });

  it('impede que uma IA ou outra operação comece no meio', async () => {
    const guard = new RepositoryGuard();
    let finish!: () => void;
    const pull = guard.exclusively(repo.dir, agents(), () => new Promise<void>((resolve) => (finish = resolve)));
    await expect.poll(() => finish).toBeTypeOf('function');
    await expect(guard.assertFree(repo.dir)).rejects.toThrow('O Git está alterando');
    await expect(guard.exclusively(repo.dir, agents(), nothing)).rejects.toThrow('Outra operação');
    finish();
    await pull;
    await expect(guard.assertFree(repo.dir)).resolves.toBeUndefined();
  });
});
