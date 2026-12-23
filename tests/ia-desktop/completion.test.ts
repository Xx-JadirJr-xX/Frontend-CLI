import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { FileIndex, listFiles } from '@tools/ia-desktop/main/workspace/file-index';
import { searchText } from '@tools/ia-desktop/main/workspace/text-search';
import { complete, findTrigger, mention } from '@tools/ia-desktop/renderer/session/completion';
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

  it('busca texto, com símbolos ao pé da letra ou como expressão', async () => {
    const repo = TestRepo.create();
    cleanups.push(() => repo.remove());
    repo.write('.gitignore', 'dist/\n');
    repo.write('dist/x.js', 'total(a)');
    repo.write('src/ação.ts', 'const x = 1;\r\nTotal(a)\r\n');
    const find = async (query: string, regex = false, matchCase = false) => (await searchText(repo.dir, { query, regex, matchCase })).matches;
    expect(await find('total(a')).toEqual([{ path: 'src/ação.ts', line: 2, text: 'Total(a)' }]);
    expect(await find('total(a', false, true)).toEqual([]);
    expect(await find('^const.*[0-9];', true)).toHaveLength(1);
    // The user's own Git settings do not get in the way.
    repo.git('config', 'submodule.recurse', 'true');
    repo.git('config', 'grep.column', 'true');
    repo.git('config', 'color.grep', 'always');
    // Says so when a file has more than what is shown.
    repo.write('muitos.txt', 'zebra\n'.repeat(101));
    const many = await searchText(repo.dir, { query: 'zebra', regex: false, matchCase: true });
    expect(many).toMatchObject({ more: true });
    expect(many.matches).toHaveLength(100);
    expect(many.matches[0]!.text).toBe('zebra');
    repo.write('enorme.js', `${'zebra;'.repeat(2_000_000)}\n`);
    expect((await searchText(repo.dir, { query: 'zebra;', regex: false, matchCase: true })).matches[0]!.text.length).toBe(300);
    // Not taken as an option.
    expect(await find('--help')).toEqual([]);
    await expect(find('(', true)).rejects.toThrow('não é válida');
  });

  it('funciona fora do Git, sem entrar em node_modules', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'ia-desktop-idx-'));
    cleanups.push(() => rmSync(dir, { recursive: true, force: true }));
    for (const folder of ['a', 'node_modules']) {
      mkdirSync(join(dir, folder));
      writeFileSync(join(dir, folder, 'x.txt'), '');
    }
    expect(await listFiles(dir)).toEqual(['a/x.txt']);
    for (const folder of ['a', 'node_modules']) writeFileSync(join(dir, folder, 'x.txt'), 'achado');
    expect((await searchText(dir, { query: 'achado', regex: false, matchCase: true })).matches.map(({ path }) => path)).toEqual(['a/x.txt']);
  });
});
