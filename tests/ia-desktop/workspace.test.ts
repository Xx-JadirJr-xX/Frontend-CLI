import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ConversationSearch } from '@tools/ia-desktop/main/conversation-search';
import { mapClaudeHistory, userText } from '@platform/main/providers/claude/history';
import { mapCodexHistory } from '@platform/main/providers/codex/history';
import { Store } from '@tools/ia-desktop/main/store';
import { listDirectory, readProjectFile, writeProjectFile } from '@tools/ia-desktop/main/workspace/files';
import { changes, fileDiff } from '@tools/ia-desktop/main/workspace/git';
import { lineComment, parseDiff } from '@platform/renderer/code/diff';

/** The store and how to close it, apart. */
class Opened {
  readonly conversations;
  readonly close;
  constructor(file: string) {
    const store = new Store(file);
    this.conversations = store.conversations;
    this.close = () => store.close();
  }
}

let dir: string;
beforeEach(() => (dir = mkdtempSync(join(tmpdir(), 'ia-desktop-ws-'))));
afterEach(() => rmSync(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }));

const run = (...args: string[]) =>
  execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'core.autocrlf=false', ...args], { cwd: dir, stdio: 'pipe' });
const write = (path: string, content: string | Buffer) => {
  mkdirSync(join(dir, path, '..'), { recursive: true });
  writeFileSync(join(dir, path), content);
};

describe('alterações do Git', () => {
  it('uma pasta comum não é um repositório', async () => {
    expect(await changes(dir)).toEqual({ root: null, branch: null, files: [] });
  });

  it('reconhece cada tipo de alteração, inclusive nomes com espaço e acento', async () => {
    run('init', '-q', '-b', 'main');
    write('muda.txt', 'um\ndois\n');
    write('some.txt', 'x\n');
    write('antigo.txt', 'a\nb\nc\nd\ne\n');
    run('add', '-A');
    run('commit', '-qm', 'início');
    write('muda.txt', 'um\ntrês\nquatro\n');
    rmSync(join(dir, 'some.txt'));
    run('mv', 'antigo.txt', 'renomeado.txt');
    write('pasta nova/olá mundo.txt', 'oi\ntchau\n');
    write('imagem.bin', Buffer.from([1, 0, 2]));

    const { branch, files } = await changes(dir);
    expect(branch).toBe('main');
    const byPath = Object.fromEntries(files.map(({ path, ...file }) => [path, file]));
    expect(byPath).toEqual({
      'muda.txt': { from: null, kind: 'update', untracked: false, added: 2, removed: 1 },
      'some.txt': { from: null, kind: 'delete', untracked: false, added: 0, removed: 1 },
      'renomeado.txt': { from: 'antigo.txt', kind: 'rename', untracked: false, added: 0, removed: 0 },
      'pasta nova/olá mundo.txt': { from: null, kind: 'add', untracked: true, added: 2, removed: 0 },
      'imagem.bin': { from: null, kind: 'add', untracked: true, added: null, removed: null },
    });

    const lines = parseDiff(await fileDiff(dir, files.find(({ path }) => path === 'muda.txt')!));
    expect(lines.filter(({ kind }) => kind !== 'hunk')).toEqual([
      { kind: 'same', text: 'um', number: 1 },
      { kind: 'del', text: 'dois', number: 2 },
      { kind: 'add', text: 'três', number: 2 },
      { kind: 'add', text: 'quatro', number: 3 },
    ]);
    expect(await fileDiff(dir, files.find(({ untracked, added }) => untracked && added)!)).toContain('+tchau');
  });

  it('funciona antes do primeiro commit e a partir de uma subpasta', async () => {
    run('init', '-q');
    write('sub/a.txt', 'a\n');
    run('add', '-A');
    write('sub/b.txt', 'b\n');
    const { files } = await changes(join(dir, 'sub'));
    expect(files.map(({ path, added }) => [path, added])).toEqual([['sub/a.txt', 1], ['sub/b.txt', 1]]);
    expect(await fileDiff(join(dir, 'sub'), files[0]!)).toContain('+a');
  });

  it('trata colchetes como parte do nome', async () => {
    run('init', '-q');
    for (const name of ['a[1].txt', 'a1.txt']) write(name, 'x\n');
    run('add', '-A');
    run('commit', '-qm', 'x');
    write('a[1].txt', 'certo\n');
    write('a1.txt', 'errado\n');
    const { files } = await changes(dir);
    const diff = await fileDiff(dir, files.find(({ path }) => path === 'a[1].txt')!);
    expect(diff).toContain('+certo');
    expect(diff).not.toContain('errado');
  });

  it('mostra uma única alteração quando o arquivo foi removido do índice e recriado', async () => {
    run('init', '-q');
    write('a.txt', 'um\ndois\n');
    run('add', '-A');
    run('commit', '-qm', 'x');
    run('rm', '-q', '--cached', 'a.txt');
    write('a.txt', 'um\ntrês\n');
    const { files } = await changes(dir);
    expect(files).toEqual([{ path: 'a.txt', from: null, kind: 'update', untracked: true, added: 1, removed: 1 }]);
    expect(parseDiff(await fileDiff(dir, files[0]!)).map(({ kind }) => kind)).toEqual(['hunk', 'same', 'del', 'add']);
  });

  it('não lê arquivos de fora do repositório', async () => {
    run('init', '-q');
    await expect(fileDiff(dir, { path: '../../segredo.txt', from: null, untracked: true, kind: 'add' })).rejects.toThrow();
  });
});

describe('arquivos do projeto', () => {
  it('lista pastas primeiro e esconde o que não interessa', async () => {
    write('b.txt', '');
    write('a/x.txt', '');
    write('node_modules/y.txt', '');
    expect((await listDirectory(dir, '.')).map(({ name }) => name)).toEqual(['a', 'b.txt']);
  });

  it('não sai da pasta, nem por meio de um link', async () => {
    write('dentro/ok.txt', 'ok');
    write('fora.txt', 'segredo');
    const project = join(dir, 'dentro');
    symlinkSync(dir, join(project, 'atalho'), 'junction');
    expect(await readProjectFile(project, 'ok.txt')).toEqual({ kind: 'text', text: 'ok', readOnly: false });
    for (const path of ['../fora.txt', 'atalho/fora.txt', join(dir, 'fora.txt')]) {
      await expect(readProjectFile(project, path), path).rejects.toThrow('fora da pasta');
    }
  });

  it('salva só se o arquivo ainda é o que foi aberto', async () => {
    write('a.txt', 'um\r\ndois');
    await writeProjectFile(dir, 'a.txt', 'um\r\ndois', 'um\r\ntrês');
    await expect(writeProjectFile(dir, 'a.txt', 'um\r\ndois', 'x')).rejects.toThrow('mudou no disco');
    expect(await readProjectFile(dir, 'a.txt')).toEqual({ kind: 'text', text: 'um\r\ntrês', readOnly: false });
    await expect(writeProjectFile(join(dir), '../fora.txt', '', 'x')).rejects.toThrow();
    write('latin.txt', Buffer.from('ação', 'latin1'));
    expect(await readProjectFile(dir, 'latin.txt')).toMatchObject({ readOnly: true });
  });

  it('não tenta mostrar arquivos binários ou enormes', async () => {
    write('b.bin', Buffer.from([0, 1]));
    write('g.txt', 'x'.repeat(1_000_001));
    expect(await readProjectFile(dir, 'b.bin')).toEqual({ kind: 'binary' });
    expect(await readProjectFile(dir, 'g.txt')).toEqual({ kind: 'too-large', bytes: 1_000_001 });
  });
});

describe('histórico', () => {
  it('separa o que o usuário escreveu do que o CLI acrescenta', () => {
    expect(userText('Oi')).toBe('Oi');
    expect(userText('<command-name>/clear</command-name>')).toBe('');
    expect(userText([{ type: 'text', text: '<system-reminder>x</system-reminder>' }, { type: 'text', text: 'Corrija' }])).toBe('Corrija');
    expect(userText([{ type: 'tool_result', content: 'x' }])).toBe('');
  });

  it('remonta uma conversa do Claude', () => {
    const base = { session_id: 's', parent_tool_use_id: null, parent_agent_id: null };
    const events = mapClaudeHistory([
      { ...base, type: 'user', uuid: '1', message: { content: 'Liste' } },
      { ...base, type: 'assistant', uuid: '2', message: { id: 'm', content: [{ type: 'tool_use', id: 't', name: 'Bash', input: { command: 'ls' } }] } },
      { ...base, type: 'user', uuid: '3', message: { content: [{ type: 'tool_result', tool_use_id: 't', content: 'a.txt' }] } },
    ]);
    const items = events.flatMap((event) => (event.type === 'item' ? [event.item] : []));
    expect(items).toMatchObject([{ kind: 'user', text: 'Liste' }, { status: 'running' }, { status: 'ok', output: 'a.txt' }]);
  });

  it('remonta uma conversa do Codex', () => {
    const events = mapCodexHistory([
      { items: [{ type: 'userMessage', id: '1', content: [{ type: 'text', text: 'Oi' }] }, { type: 'agentMessage', id: '2', text: 'Olá' }] },
    ]);
    expect(events).toMatchObject([{ item: { kind: 'user', text: 'Oi' } }, { item: { kind: 'assistant', text: 'Olá' } }]);
  });
});

describe('banco de dados', () => {
  it('atualiza um banco da versão anterior sem perder dados', () => {
    const file = join(dir, 'a.db');
    const old = new DatabaseSync(file);
    old.exec(`CREATE TABLE trusted_folders (path TEXT PRIMARY KEY, trusted_at INTEGER NOT NULL);
      CREATE TABLE usage (provider TEXT NOT NULL, native_id TEXT NOT NULL, cwd TEXT NOT NULL, model TEXT, input INTEGER NOT NULL,
        cached INTEGER NOT NULL, output INTEGER NOT NULL, cost_usd REAL, updated_at INTEGER NOT NULL, PRIMARY KEY (provider, native_id));
      INSERT INTO usage VALUES ('codex', 'a', 'C:\\p', NULL, 10, 5, 1, NULL, 1); PRAGMA user_version = 1;`);
    old.close();
    const store = new Store(file);
    // Projects used before the list existed are on it.
    expect(store.listProjects()).toEqual(['C:\\p']);
    const usage = { input: 30, cached: 0, output: 3, contextUsed: null, contextWindow: null, costUsd: 0.5 };
    // The second report of a conversation replaces the first.
    for (const input of [20, 30]) store.recordUsage({ provider: 'claude', nativeId: 'b', cwd: 'C:\\p', model: null, usage: { ...usage, input } });
    expect(store.usageByProject()).toEqual([
      { provider: 'claude', cwd: 'C:\\p', conversations: 1, input: 30, cached: 0, output: 3, costUsd: 0.5 },
      { provider: 'codex', cwd: 'C:\\p', conversations: 1, input: 10, cached: 5, output: 1, costUsd: null },
    ]);
    store.touchProject('C:\\P');
    store.touchProject('c:\\p');
    expect(store.listProjects()).toEqual(['C:\\p']);
    store.close();
  });
});

describe('organização das conversas', () => {
  const entry = (nativeId: string, updatedAt = 1) => ({ provider: 'codex' as const, nativeId, title: 'original', updatedAt, cwd: 'C:\\p' });

  it('guarda nome, fixação e arquivo sem que um apague o outro', () => {
    const { conversations, close } = new Opened(join(dir, 'b.db'));
    conversations.update(entry('a'), { title: 'Frete' });
    conversations.update(entry('a'), { pinned: true });
    conversations.update(entry('a'), { archived: true });
    conversations.update(entry('a'), { pinned: false });
    expect(conversations.decorate([entry('a'), entry('b')])).toMatchObject([
      { title: 'Frete', pinned: false, archived: true },
      { title: 'original', pinned: false, archived: false },
    ]);
    close();
  });

  it('busca no que foi dito, sem acentos e com palavras incompletas', async () => {
    const { conversations, close } = new Opened(join(dir, 'c.db'));
    const texts: Record<string, string> = { a: 'O cálculo do frete está errado', b: 'Outra coisa' };
    const reads: string[] = [];
    let version = 1;
    const search = new ConversationSearch(conversations, {
      history: async () => conversations.decorate([entry('a', version), entry('b'), entry('quebrada')]),
      read: async ({ nativeId }) => {
        reads.push(nativeId);
        if (!texts[nativeId]) throw new Error('ilegível');
        return [{ type: 'item', item: { kind: 'user', id: '1', text: texts[nativeId] } }];
      },
    });
    const { hits, unread } = await search.search('calculo fre');
    expect(unread).toBe(0);
    expect(hits.map(({ entry: { nativeId } }) => nativeId)).toEqual(['a']);
    expect(hits[0]!.snippet).toContain('\u0001cálculo\u0002');
    // Read once, and again only when it changes. One that failed waits before the next try.
    expect(reads).toEqual(['a', 'b', 'quebrada']);
    texts.a = 'Agora fala de cupom';
    version = 2;
    expect((await search.search('frete')).hits).toEqual([]);
    expect(reads.slice(3)).toEqual(['a']);
    // Symbols are not operators.
    expect((await search.search('cupom" (')).hits).toHaveLength(1);
    expect((await search.search('"*')).hits).toEqual([]);
    // A failure keeps what was already known, and what is no longer listed does not show up.
    texts.a = '';
    version = 3;
    expect((await search.search('cupom')).hits).toHaveLength(1);
    conversations.index(entry('removida'), 'cupom cupom cupom');
    expect((await search.search('cupom')).hits.map(({ entry: { nativeId } }) => nativeId)).toEqual(['a']);
    close();
  });

  it('responde com o que já sabe quando uma leitura demora', async () => {
    const { conversations, close } = new Opened(join(dir, 'd.db'));
    conversations.index(entry('a'), 'frete');
    const search = new ConversationSearch(conversations, { history: async () => conversations.decorate([entry('a'), entry('lenta')]), read: () => new Promise(() => {}) }, 50);
    expect(await search.search('frete')).toMatchObject({ hits: [{ entry: { nativeId: 'a' } }], unread: 1 });
    close();
  });
});

describe('comentário no diff', () => {
  it('ignora cabeçalhos e identifica a linha', () => {
    const lines = parseDiff('diff --git a/x b/x\n--- a/x\n+++ b/x\n@@ -3,2 +3,2 @@ função\n-velho\n+novo\n fim\n\\ No newline at end of file\n');
    expect(lines.map(({ kind, number }) => [kind, number])).toEqual([['hunk', null], ['del', 3], ['add', 3], ['same', 4]]);
    expect(lineComment('x', lines[1]!, ' volte ')).toBe('Em x, linha 3 da versão anterior (`velho`): volte');
  });
});
