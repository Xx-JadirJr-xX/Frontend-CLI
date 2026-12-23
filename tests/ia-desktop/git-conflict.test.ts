import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { parseConflicts, resolveParts } from '@tools/ia-desktop/shared/conflict';
import {
  abortOperation,
  continueOperation,
  merge,
  parseUnmerged,
  readConflict,
  rebase,
  resolveConflict,
  skipCommit,
  state,
  takeSide,
  undo,
} from '@tools/ia-desktop/main/workspace/integrate';
import { TestRepo } from './repo';

describe('parseConflicts', () => {
  const text = 'um\r\n<<<<<<< HEAD\r\nmeu\r\n||||||| base\r\nantes\r\n=======\r\ndele\r\n>>>>>>> tema\r\ntrês';

  it('separa as versões e preserva os finais de linha', () => {
    const parts = parseConflicts(text)!;
    expect(parts).toEqual([{ kind: 'same', text: 'um\r\n' }, { kind: 'conflict', ours: 'meu\r\n', theirs: 'dele\r\n' }, { kind: 'same', text: 'três' }]);
    expect(resolveParts(parts, ['ours'])).toBe('um\r\nmeu\r\ntrês');
    expect(resolveParts(parts, ['theirs-ours'])).toBe('um\r\ndele\r\nmeu\r\ntrês');
    expect(() => resolveParts(parts, [])).toThrow();
  });

  it('não confunde texto comum com marcas, nem aceita marcas quebradas', () => {
    expect(parseConflicts('título\n=======\ntexto\n')).toEqual([{ kind: 'same', text: 'título\n=======\ntexto\n' }]);
    expect(parseConflicts('<<<<<<< a\nx\n')).toBeNull();
    expect(parseConflicts('<<<<<<< a\nx\n>>>>>>> b\n')).toBeNull();
    expect(parseConflicts('')).toEqual([]);
  });

  it('reconhece marcas de outro tamanho', () => {
    const wide = `<${'<'.repeat(9)} a\nmeu\n${'='.repeat(10)}\ndele\n${'>'.repeat(10)} b\n`;
    expect(parseConflicts(wide, 10)).toEqual([{ kind: 'conflict', ours: 'meu\n', theirs: 'dele\n' }]);
  });

  it('sabe de que lado cada arquivo ainda existe', () => {
    const record = (stage: number, path: string) => `100644 ${'a'.repeat(40)} ${stage}\t${path}\0`;
    expect(parseUnmerged(record(1, 'a b') + record(2, 'a b') + record(3, 'a b') + record(1, 'x') + record(3, 'x'))).toEqual([
      { path: 'a b', ours: true, theirs: true },
      { path: 'x', ours: false, theirs: true },
    ]);
  });
});

describe('resolver conflitos', () => {
  let repo: TestRepo;
  beforeEach(() => {
    repo = TestRepo.copy('conflito', (template) => {
      template.init();
      template.commit('início', { 'a.txt': '1\n2\n3\n', 'some.txt': 's\n' });
      template.git('switch', '-qc', 'tema');
      template.commit('tema 1', { 'a.txt': '1\ntema\n3\n', 'some.txt': 'mudou\n' });
      template.commit('tema 2', { 'b.txt': 'b\n' });
      template.git('switch', '-q', 'main');
      template.git('rm', '-q', 'some.txt');
      template.commit('main 1', { 'a.txt': '1\nmain\n3\n' });
    });
  });
  afterEach(() => repo.remove());

  const settle = async (choice: 'ours' | 'theirs' | 'ours-theirs') => {
    const { text } = (await readConflict(repo.dir, 'a.txt'))!;
    await resolveConflict(repo.dir, 'a.txt', text, resolveParts(parseConflicts(text)!, [choice]));
  };

  it('conclui um merge depois das escolhas, e ele pode ser desfeito', async () => {
    const before = repo.head();
    expect(await merge(repo.dir, 'refs/heads/tema')).toBe('conflict');
    expect(await state(repo.dir)).toEqual({
      progress: { operation: 'merge', conflicts: [{ path: 'a.txt', ours: true, theirs: true }, { path: 'some.txt', ours: false, theirs: true }] },
      undo: null,
    });
    await expect(continueOperation(repo.dir)).rejects.toThrow('Ainda há conflito em: a.txt, some.txt');
    await expect(merge(repo.dir, 'refs/heads/tema')).rejects.toThrow('operação em andamento');
    await settle('ours-theirs');
    expect(repo.read('a.txt')).toBe('1\nmain\ntema\n3\n');
    // Deleted here and changed there: there are no lines to choose, only a side.
    expect(await readConflict(repo.dir, 'some.txt')).toBeNull();
    await takeSide(repo.dir, 'some.txt', 'ours');
    expect(existsSync(join(repo.dir, 'some.txt'))).toBe(false);
    expect(await continueOperation(repo.dir)).toBe('done');
    expect(repo.git('rev-list', '--merges', '--count', 'HEAD')).toBe('1');
    await undo(repo.dir);
    expect(repo.head()).toBe(before);
  });

  it('cancelar devolve tudo ao que era', async () => {
    const before = repo.head();
    await merge(repo.dir, 'refs/heads/tema');
    await takeSide(repo.dir, 'some.txt', 'theirs');
    expect(repo.read('some.txt')).toBe('mudou\n');
    await abortOperation(repo.dir);
    expect(repo.head()).toBe(before);
    expect(repo.git('status', '--porcelain')).toBe('');
    expect(await state(repo.dir)).toEqual({ progress: null, undo: null });
    await expect(abortOperation(repo.dir)).rejects.toThrow('Não há operação');
  });

  it('continua um rebase até o fim e o desfaz inteiro', async () => {
    repo.git('switch', '-q', 'tema');
    const before = repo.head();
    expect(await rebase(repo.dir, 'refs/heads/main')).toBe('conflict');
    expect((await state(repo.dir)).progress!.operation).toBe('rebase');
    await settle('theirs');
    await takeSide(repo.dir, 'some.txt', 'theirs');
    expect(await continueOperation(repo.dir)).toBe('done');
    expect(repo.git('log', '--format=%s').split('\n')).toEqual(['tema 2', 'tema 1', 'main 1', 'início']);
    // While rebasing, "theirs" is the user's own commit.
    expect(repo.read('a.txt')).toBe('1\ntema\n3\n');
    await undo(repo.dir);
    expect(repo.head()).toBe(before);
  });

  it('pula um commit do rebase', async () => {
    repo.git('switch', '-q', 'tema');
    await rebase(repo.dir, 'refs/heads/main');
    expect(await skipCommit(repo.dir)).toBe('done');
    expect(repo.git('log', '--format=%s').split('\n')).toEqual(['tema 2', 'main 1', 'início']);
  });

  it('não abre por trechos um arquivo em outra codificação', async () => {
    const latin = (word: string) => Buffer.from(`${word} ação\n`, 'latin1');
    for (const [branch, word] of [['tema', 'dele'], ['main', 'meu']] as const) {
      repo.git('switch', '-q', branch);
      writeFileSync(join(repo.dir, 'antigo.txt'), latin(word));
      repo.commit(word);
    }
    await merge(repo.dir, 'refs/heads/tema');
    expect(await readConflict(repo.dir, 'antigo.txt')).toBeNull();
    await takeSide(repo.dir, 'antigo.txt', 'theirs');
    expect(readFileSync(join(repo.dir, 'antigo.txt'))).toEqual(latin('dele'));
  });

  it('usa o tamanho de marca que o projeto definiu', async () => {
    repo.write('.gitattributes', '*.txt conflict-marker-size=12\n');
    repo.commit('atributos');
    await merge(repo.dir, 'refs/heads/tema');
    const { text, markerSize } = (await readConflict(repo.dir, 'a.txt'))!;
    expect(markerSize).toBe(12);
    expect(parseConflicts(text, markerSize)!.filter(({ kind }) => kind === 'conflict')).toHaveLength(1);
  });

  it('não grava por cima do que mudou enquanto o usuário escolhia', async () => {
    await merge(repo.dir, 'refs/heads/tema');
    const { text } = (await readConflict(repo.dir, 'a.txt'))!;
    repo.write('a.txt', 'resolvido pela IA\n');
    await expect(resolveConflict(repo.dir, 'a.txt', text, 'x')).rejects.toThrow('mudou enquanto você escolhia');
    expect(repo.read('a.txt')).toBe('resolvido pela IA\n');
    // Accepting what is there now is a resolution too.
    await resolveConflict(repo.dir, 'a.txt', 'resolvido pela IA\n', 'resolvido pela IA\n');
    expect((await state(repo.dir)).progress!.conflicts.map(({ path }) => path)).toEqual(['some.txt']);
  });
});
