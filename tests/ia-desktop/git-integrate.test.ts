import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { push } from '@tools/ia-desktop/main/workspace/actions';
import { cherryPick, merge, pullDiverged, pushReplacing, rebase, revert, state, undo } from '@tools/ia-desktop/main/workspace/integrate';
import { TestRepo } from './repo';

let repo: TestRepo;
beforeEach(() => {
  // main has moved on by one commit, and so has `tema`.
  repo = TestRepo.copy('duas-branches', (template) => {
    template.init();
    template.commit('início', { 'a.txt': 'a\n', '.gitignore': '.env\n' });
    template.git('switch', '-qc', 'tema');
    template.commit('no tema', { 'tema.txt': 't\n' });
    template.git('switch', '-q', 'main');
    template.commit('na main', { 'main.txt': 'm\n' });
  });
});
afterEach(() => repo.remove());

const subjects = () => repo.git('log', '--format=%s').split('\n');

describe('integrar e desfazer', () => {
  it('faz o merge, informa quando não há nada novo e desfaz', async () => {
    const before = repo.head();
    expect(await merge(repo.dir, 'refs/heads/tema')).toBe('done');
    expect(repo.read('tema.txt')).toBe('t\n');
    expect(await state(repo.dir)).toEqual({ progress: null, undo: { label: 'merge de tema', published: false } });
    repo.write('solto.txt', 'não some\n');
    await undo(repo.dir);
    expect(repo.head()).toBe(before);
    expect(repo.read('solto.txt')).toBe('não some\n');
    expect((await state(repo.dir)).undo).toBeNull();
    await merge(repo.dir, 'refs/heads/tema');
    // A second merge that finds nothing new leaves the first one undoable.
    expect(await merge(repo.dir, 'refs/heads/tema')).toBe('nothing');
    expect((await state(repo.dir)).undo).toMatchObject({ label: 'merge de tema' });
    expect(subjects()[0]).toBe("Merge branch 'tema'");
  });

  it('faz o rebase e volta exatamente ao que era', async () => {
    repo.git('switch', '-q', 'tema');
    const before = repo.head();
    expect(await rebase(repo.dir, 'refs/heads/main')).toBe('done');
    expect(subjects()).toEqual(['no tema', 'na main', 'início']);
    await undo(repo.dir);
    expect(repo.head()).toBe(before);
  });

  it('não desfaz depois de um commit novo nem em outra branch', async () => {
    await merge(repo.dir, 'refs/heads/tema');
    repo.git('switch', '-q', 'tema');
    expect((await state(repo.dir)).undo).toBeNull();
    repo.git('switch', '-q', 'main');
    expect((await state(repo.dir)).undo).not.toBeNull();
    repo.commit('mais um');
    await expect(undo(repo.dir)).rejects.toThrow('algo novo depois');
    expect(subjects()[0]).toBe('mais um');
  });

  it('traz e reverte commits, inclusive um merge', async () => {
    expect(await cherryPick(repo.dir, repo.git('rev-parse', 'tema'))).toBe('done');
    expect(repo.read('tema.txt')).toBe('t\n');
    // Bringing what is already here changes nothing and leaves nothing pending.
    expect(await cherryPick(repo.dir, repo.git('rev-parse', 'tema'))).toBe('nothing');
    expect(await state(repo.dir)).toMatchObject({ progress: null });
    expect(await revert(repo.dir, repo.head())).toBe('done');
    expect(repo.git('ls-files')).not.toContain('tema.txt');
    repo.git('switch', '-qc', 'nova', 'HEAD~2');
    repo.git('merge', '-q', '--no-edit', 'tema');
    expect(await revert(repo.dir, repo.head())).toBe('done');
    expect(repo.git('ls-files')).not.toContain('tema.txt');
  });

  it('exige a pasta limpa e não aceita uma opção como branch', async () => {
    await expect(merge(repo.dir, '--abort')).rejects.toThrow('Não encontrei');
    repo.write('a.txt', 'mexido\n');
    await expect(rebase(repo.dir, 'refs/heads/tema')).rejects.toThrow('alterações sem commit');
    expect(repo.read('a.txt')).toBe('mexido\n');
  });

  it('integra a branch escolhida mesmo quando uma tag tem o nome dela', async () => {
    repo.git('tag', 'tema', 'HEAD~1');
    expect(await merge(repo.dir, 'refs/heads/tema')).toBe('done');
    expect(repo.read('tema.txt')).toBe('t\n');
  });

  it('protege arquivos locais que estão no caminho de uma pasta, e o contrário', async () => {
    repo.commit('ignora mais', { '.gitignore': '.env\nlocal\nnotas\n' });
    repo.git('switch', '-qc', 'pastas');
    repo.write('local/config.txt', 'x');
    repo.write('notas', 'x');
    repo.git('add', '-f', 'local/config.txt', 'notas');
    repo.git('commit', '-qm', 'pastas');
    repo.git('switch', '-q', 'main');
    repo.write('local', 'meu arquivo');
    repo.write('notas/hoje.txt', 'minha nota');
    await expect(merge(repo.dir, 'refs/heads/pastas')).rejects.toThrow('só existem no projeto: local, notas/hoje.txt');
    expect(repo.read('local')).toBe('meu arquivo');
    expect(repo.read('notas/hoje.txt')).toBe('minha nota');
  });

  it('nunca substitui um arquivo ignorado', async () => {
    repo.git('switch', '-q', 'tema');
    repo.write('.env', 'do tema');
    repo.git('add', '-f', '.env');
    repo.git('commit', '-qm', 'env');
    const sha = repo.head();
    repo.git('switch', '-q', 'main');
    repo.write('.env', 'meu');
    for (const attempt of [() => merge(repo.dir, 'refs/heads/tema'), () => rebase(repo.dir, 'refs/heads/tema'), () => cherryPick(repo.dir, sha)]) {
      await expect(attempt()).rejects.toThrow('só existem no projeto: .env');
    }
    expect(repo.read('.env')).toBe('meu');
  });
});

describe('servidor com os dois lados à frente', () => {
  it.each(['merge', 'rebase'] as const)('junta por %s, e avisa que desfazer afeta o que já foi enviado', async (how) => {
    const colleague = repo.publish();
    colleague.commit('da colega', { 'c.txt': 'c\n' });
    colleague.git('push', '-q');
    repo.commit('meu', { 'meu.txt': 'x\n' });
    expect(await pullDiverged(repo.dir, how)).toBe('done');
    expect(subjects()).toEqual(expect.arrayContaining(['da colega', 'meu']));
    expect(repo.git('rev-list', '--merges', '--count', 'HEAD')).toBe(how === 'merge' ? '1' : '0');
    expect((await state(repo.dir)).undo).toMatchObject({ published: false });
    expect(await push(repo.dir)).toBe(true);
    expect((await state(repo.dir)).undo).toMatchObject({ published: true });
  });

  it('substitui o que é meu no servidor, mas nunca o trabalho de outra pessoa', async () => {
    const colleague = repo.publish();
    repo.commit('meu', { 'meu.txt': 'x\n' });
    await push(repo.dir);
    repo.git('commit', '-q', '--amend', '-m', 'meu, corrigido');
    expect(await push(repo.dir)).toBe(false);
    await pushReplacing(repo.dir);
    expect(repo.git('log', '-1', '--format=%s', 'origin/main')).toBe('meu, corrigido');

    colleague.git('pull', '-q');
    colleague.commit('da colega');
    colleague.git('push', '-q');
    repo.git('commit', '-q', '--amend', '-m', 'meu, de novo');
    await expect(pushReplacing(repo.dir)).rejects.toThrow('apagaria o trabalho');
    // Having merely fetched it is not the same as having it.
    repo.git('fetch', '-q');
    await expect(pushReplacing(repo.dir)).rejects.toThrow('apagaria o trabalho');
  });
});
