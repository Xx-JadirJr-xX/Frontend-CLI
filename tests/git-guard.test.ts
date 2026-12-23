import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { SessionSnapshot } from '@shared/session';
import { assertNobodyWorking } from '../src/main/git-api';
import { TestRepo } from './repo';

let repo: TestRepo;
beforeEach(() => (repo = TestRepo.create()));
afterEach(() => repo.remove());

const working = (cwd: string, running = true) => ({
  list: () => [{ provider: 'codex', title: 'Frete', cwd, running, closed: false, requests: [] } as unknown as SessionSnapshot],
});

describe('trava enquanto uma IA trabalha', () => {
  it('vale para o repositório inteiro, inclusive a partir de uma subpasta', async () => {
    const sub = join(repo.dir, 'web');
    mkdirSync(sub);
    await expect(assertNobodyWorking(working(sub), repo.dir)).rejects.toThrow('O Codex está trabalhando nesta pasta, em "Frete"');
  });

  it('não atrapalha quem trabalha em uma cópia, nem quando a IA já terminou', async () => {
    const copy = join(repo.dir, '..', 'copia');
    repo.git('worktree', 'add', '-q', '-b', 'copia', copy);
    await assertNobodyWorking(working(copy), repo.dir);
    await assertNobodyWorking(working(repo.dir, false), repo.dir);
  });
});
