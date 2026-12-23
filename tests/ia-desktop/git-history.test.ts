import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { layoutGraph } from '@tools/ia-desktop/shared/git';
import { commitDetails, commitFileDiff, commits, overview, parseRefs } from '@tools/ia-desktop/main/workspace/history';
import { TestRepo } from './repo';

let repo: TestRepo;
beforeEach(() => (repo = TestRepo.empty()));
afterEach(() => repo.remove());

describe('layoutGraph', () => {
  const graph = (text: string) =>
    layoutGraph(text.split(' ').map((entry) => {
      const [sha = '', parents = ''] = entry.split(':');
      return { sha, parents: parents.split(',').filter(Boolean) };
    }));

  it('mantém uma linha reta em um histórico simples', () => {
    const { rows, columns } = graph('c:b b:a a:');
    expect(columns).toBe(1);
    expect(rows.map(({ column }) => column)).toEqual([0, 0, 0]);
    expect(rows[0]!.above).toEqual([]);
    expect(rows[2]!.below).toEqual([]);
  });

  it('abre e fecha uma coluna em um merge', () => {
    const { rows, columns } = graph('m:a,f f:b a:b b:');
    expect(columns).toBe(2);
    expect(rows.map(({ column }) => column)).toEqual([0, 1, 0, 0]);
    expect(rows[0]!.below).toEqual([{ from: 0, to: 0, color: 0 }, { from: 0, to: 1, color: 1 }]);
    // Both lines meet at the common ancestor.
    expect(rows[3]!.above).toEqual([{ from: 0, to: 0, color: 0 }, { from: 1, to: 0, color: 1 }]);
  });

  it('cada linha continua exatamente onde a anterior parou', () => {
    const { rows } = graph('m:c,d,e x:c d:b c:b e:a b:a a:');
    rows.slice(1).forEach((row, index) => {
      const ends = new Set(rows[index]!.below.map(({ to }) => to));
      expect(new Set(row.above.map(({ from }) => from))).toEqual(ends);
    });
  });

  it('reaproveita colunas livres', () => {
    expect(graph('a:r b:r r:q c:q q:').columns).toBe(2);
  });
});

describe('leitura do repositório', () => {
  it('interpreta os nomes ligados a um commit', () => {
    expect(parseRefs('HEAD -> refs/heads/main, tag: refs/tags/v1, refs/remotes/origin/main, refs/remotes/origin/HEAD, refs/heads/a/b')).toEqual([
      { kind: 'head', name: 'main' },
      { kind: 'tag', name: 'v1' },
      { kind: 'remote', name: 'origin/main' },
      { kind: 'branch', name: 'a/b' },
    ]);
    expect(parseRefs('HEAD')).toEqual([{ kind: 'head', name: 'HEAD' }]);
    expect(parseRefs('')).toEqual([]);
  });

  it('funciona em um repositório sem commits', async () => {
    expect(await overview(repo.dir)).toMatchObject({ branch: 'main', head: null, branches: [], stashes: [] });
    expect(await commits(repo.dir, 50)).toEqual([]);
  });

  it('lista branches com a distância até o servidor', async () => {
    repo.commit('um', { 'a.txt': '1' });
    const colleague = repo.publish();
    colleague.commit('do colega');
    colleague.git('push', '-q');
    repo.commit('meu 1');
    repo.commit('meu 2');
    repo.git('branch', 'função/x');
    repo.git('fetch', '-q');
    repo.write('a.txt', '2');
    repo.git('stash', 'push', '-q', '-m', 'para depois');

    const { branches, stashes, remotes } = (await overview(repo.dir))!;
    expect(remotes).toEqual(['origin']);
    expect(branches.find(({ name }) => name === 'main')).toMatchObject({ current: true, upstream: 'origin/main', ahead: 2, behind: 1, gone: false });
    expect(branches.find(({ name }) => name === 'função/x')).toMatchObject({ current: false, upstream: null });
    expect(branches.filter(({ remote }) => remote).map(({ name }) => name)).toEqual(['origin/main']);
    expect(stashes).toMatchObject([{ message: 'para depois' }]);
    // What was stashed is not part of the history.
    expect((await commits(repo.dir, 50)).map(({ subject }) => subject).sort()).toEqual(['do colega', 'meu 1', 'meu 2', 'um']);
  });

  it('mostra commits com aspas, acentos e mais de uma linha', async () => {
    repo.commit('título "com" | aspas\n\ncorpo\nem duas linhas');
    const [commit] = await commits(repo.dir, 10);
    expect(commit).toMatchObject({ subject: 'título "com" | aspas', author: 'Teste', parents: [], refs: [{ kind: 'head', name: 'main' }] });
    expect(await commitDetails(repo.dir, commit!.sha)).toMatchObject({ message: 'título "com" | aspas\n\ncorpo\nem duas linhas', email: 't@t' });
  });

  it('lê o primeiro commit de um repositório SHA-256', async () => {
    execFileSync('git', ['init', '-q', '--object-format=sha256', join(repo.dir, 'novo')]);
    const other = new TestRepo(join(repo.dir, 'novo'));
    other.identify();
    const sha = other.commit('um', { 'a.txt': 'a\n' });
    const { files } = await commitDetails(other.dir, sha);
    expect(files).toMatchObject([{ path: 'a.txt', kind: 'add', added: 1 }]);
    expect(await commitFileDiff(other.dir, sha, files[0]!)).toContain('+a');
  });

  it('compara cada commit com o anterior, inclusive o primeiro e um merge', async () => {
    const first = repo.commit('um', { 'a.txt': 'a\nb\nc\nd\n', 'b.txt': 'x\n' });
    repo.git('switch', '-qc', 'lado');
    repo.git('mv', 'a.txt', 'novo.txt');
    const side = repo.commit('lado', { 'b.txt': 'x\ny\n' });
    repo.git('switch', '-q', 'main');
    repo.commit('dois', { 'c.txt': 'c\n' });
    repo.git('merge', '-q', '--no-edit', 'lado');
    const merge = repo.head();

    expect((await commitDetails(repo.dir, first)).files.map(({ path, kind }) => [path, kind])).toEqual([['a.txt', 'add'], ['b.txt', 'add']]);
    const { files } = await commitDetails(repo.dir, side);
    expect(files).toEqual([
      { path: 'b.txt', from: null, kind: 'update', added: 1, removed: 0 },
      { path: 'novo.txt', from: 'a.txt', kind: 'rename', added: 0, removed: 0 },
    ]);
    expect(await commitFileDiff(repo.dir, side, files[0]!)).toContain('+y');
    // The merge brings what the side branch changed, not what main already had.
    expect((await commitDetails(repo.dir, merge)).files.map(({ path }) => path)).toEqual(['b.txt', 'novo.txt']);
    await expect(commitDetails(repo.dir, '--output=x')).rejects.toThrow('inválido');
  });
});
