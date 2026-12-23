import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { FileIndex, listFiles } from '../src/main/workspace/file-index';
import { complete, findTrigger, mention } from '../src/renderer/src/session/completion';
import { TestRepo } from './repo';

describe('completar menções', () => {
  it('reconhece o que está sendo digitado, e não um e-mail', () => {
    expect(findTrigger('veja @src/a', 11)).toEqual({ kind: 'file', start: 5, query: 'src/a' });
    expect(findTrigger('@', 1)).toEqual({ kind: 'file', start: 0, query: '' });
    expect(findTrigger('(@x', 3)).toMatchObject({ start: 1, query: 'x' });
    expect(findTrigger('veja @"minha pas', 16)).toEqual({ kind: 'file', start: 5, query: 'minha pas' });
    expect(findTrigger('ana@empresa', 11)).toBeNull();
    expect(findTrigger('@a depois', 9)).toBeNull();
    expect(findTrigger('/rev', 4)).toEqual({ kind: 'command', start: 0, query: 'rev' });
    expect(findTrigger('veja /rev', 9)).toBeNull();
    expect(findTrigger('/rev a', 6)).toBeNull();
    // Only what is before the caret counts.
    expect(findTrigger('@abc', 2)).toMatchObject({ query: 'a' });
  });

  it('troca só o trecho digitado', () => {
    const trigger = findTrigger('leia @fr e siga', 8)!;
    expect(complete('leia @fr e siga', 8, trigger, '@frete.ts')).toEqual({ text: 'leia @frete.ts e siga', caret: 15 });
    expect(complete('@fr', 3, findTrigger('@fr', 3)!, '@frete.ts')).toEqual({ text: '@frete.ts ', caret: 10 });
    // With the caret in the middle, the rest of the old mention goes too.
    expect(complete('@frete.ts x', 3, findTrigger('@frete.ts x', 3)!, '@frete.ts').text).toBe('@frete.ts x');
    expect(complete('@"a b.ts" x', 4, findTrigger('@"a b.ts" x', 4)!, '@"a b.ts"').text).toBe('@"a b.ts" x');
    expect(mention('minha pasta/a.ts')).toBe('@"minha pasta/a.ts"');
  });
});

describe('arquivos do projeto', () => {
  const cleanups: (() => void)[] = [];
  afterEach(() => cleanups.splice(0).forEach((run) => run()));

  it('segue o .gitignore e dá preferência ao nome do arquivo', async () => {
    const repo = TestRepo.create();
    cleanups.push(() => repo.remove());
    for (const path of ['frete/index.ts', 'src/calculo-frete.ts', 'src/frete.ts', 'dist/frete.js', 'src/ação.ts']) repo.write(path, '');
    repo.write('.gitignore', 'dist/\n');
    const index = new FileIndex();
    expect(await index.search(repo.dir, 'frete', 10)).toEqual(['src/frete.ts', 'src/calculo-frete.ts', 'frete/index.ts']);
    expect(await index.search(repo.dir, 'acao', 10)).toEqual(['src/ação.ts']);
    expect(await index.search(repo.dir, 'src\\fre', 1)).toEqual(['src/frete.ts']);
  });

  it('não oferece o que foi excluído nem, em uma cópia, o que não tem commit', async () => {
    const repo = TestRepo.create();
    cleanups.push(() => repo.remove());
    rmSync(join(repo.dir, 'a.txt'));
    repo.write('novo.txt', '');
    expect((await listFiles(repo.dir)).sort()).toEqual(['b.txt', 'novo.txt']);
    expect(await listFiles(repo.dir, true)).toEqual(['a.txt', 'b.txt']);
  });

  it('funciona fora do Git, sem entrar em node_modules', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'ia-desktop-idx-'));
    cleanups.push(() => rmSync(dir, { recursive: true, force: true }));
    for (const folder of ['a', 'node_modules']) {
      mkdirSync(join(dir, folder));
      writeFileSync(join(dir, folder, 'x.txt'), '');
    }
    expect(await listFiles(dir)).toEqual(['a/x.txt']);
  });
});
