import { describe, expect, it, vi } from 'vitest';
import { OlderPins } from '@tools/ia-desktop/main/older-pins';
import { refresh } from '@tools/ia-desktop/renderer/extensions/merge';
import { joinText, moveDraft, shelved } from '@tools/ia-desktop/renderer/session/drafts';

describe('mensagens não enviadas', () => {
  it('acompanham a conversa quando ela fecha e abre de novo', () => {
    const file = { id: 'a' } as never;
    const closed = moveDraft({ drafts: { s1: 'texto', s2: 'outro' }, attachments: { s1: [file] } }, 's1', 'codex:n1');
    expect(closed).toEqual({ drafts: { s2: 'outro', 'codex:n1': 'texto' }, attachments: { 'codex:n1': [file] } });
    expect(moveDraft(closed, 'codex:n1', 's9')).toEqual({ drafts: { s2: 'outro', s9: 'texto' }, attachments: { s9: [file] } });
    // Opening a conversation that is already open keeps what is there.
    expect(moveDraft({ drafts: { s1: 'aqui' }, attachments: {} }, 'codex:n1', 's1').drafts).toEqual({ s1: 'aqui' });
  });

  it('de uma conversa ainda sem resposta viram a próxima tarefa', () => {
    const open = [{ id: 's1', provider: 'claude', nativeId: null }, { id: 's2', provider: 'codex', nativeId: 'n2' }] as never;
    expect(shelved({ drafts: { new: 'tarefa', s1: 'sem id', s2: 'com id' }, attachments: {} }, open).drafts).toEqual({ new: 'tarefa\n\nsem id', 'codex:n2': 'com id' });
  });

  it('junta a que falhou com o que foi escrito depois', () => {
    expect(joinText('falhou', 'nova')).toBe('falhou\n\nnova');
    expect(joinText('falhou', '')).toBe('falhou');
  });
});

describe('instruções abertas', () => {
  const read = (text: string | null) => ({ provider: 'claude' as const, scope: 'project' as const, path: 'p', text, readOnly: false, problem: null });
  it('não perdem de vista de onde o usuário partiu', () => {
    const open = refresh(undefined, read('um\r\n'), 'c');
    expect(open.draft).toBe('um\n');
    // Untouched: follows the disk.
    expect(refresh(open, read('dois'), 'c')).toMatchObject({ text: 'dois', draft: 'dois', disk: null });
    // Changed on both sides: the next save is still compared with the first one.
    expect(refresh({ ...open, draft: 'meu' }, read('dois'), 'c')).toMatchObject({ text: 'um\r\n', draft: 'meu', disk: { text: 'dois' } });
    expect(refresh({ ...open, draft: 'meu' }, read('um\r\n'), 'c')).toMatchObject({ draft: 'meu', disk: null });
    // An old version of the disk is no longer offered.
    expect(refresh({ ...open, draft: 'meu', disk: { text: 'dois' } }, { ...read(null), problem: 'link' }, 'c')).toMatchObject({ draft: 'meu', disk: null, problem: 'link' });
    // It became impossible to read: what was written stays, and so does having erased everything.
    expect(refresh({ ...open, draft: '' }, { ...read(null), problem: 'link' }, 'c')).toMatchObject({ text: 'um\r\n', draft: '', problem: 'link' });
    expect(refresh({ ...open, draft: 'meu' }, { ...read(null), problem: 'link' }, 'c')).toMatchObject({ text: 'um\r\n', draft: 'meu', problem: 'link' });
  });
});

it('conversas fixadas continuam na lista, por mais antigas que sejam', async () => {
  const pins = ['a', 'b', 'c', 'x'].map((nativeId) => ({ provider: 'codex' as const, nativeId }));
  const find = vi.fn(async ({ nativeId }: { nativeId: string }) => {
    if (nativeId === 'x') throw new Error('apagada');
    return { provider: 'codex' as const, nativeId, title: nativeId, updatedAt: 1, cwd: nativeId === 'c' ? 'D:\\outro' : 'c:\\Loja' };
  });
  let now = 0;
  const older = new OlderPins(() => [...pins, { provider: 'claude', nativeId: 'z' }], find, () => now);
  const entry = (nativeId: string, title = nativeId) => ({ provider: 'codex' as const, nativeId, title, updatedAt: 1, cwd: 'c:\\Loja' });
  const missing = async () => (await older.missing([entry('a')], ['C:\\loja'], ['codex'])).map(({ nativeId }) => nativeId);
  expect(await missing()).toEqual(['b']);
  expect(await missing()).toEqual(['b']);
  expect(find).toHaveBeenCalledTimes(3);

  // The CLI may have failed for a moment, so it is asked again after a while.
  now = 60_000;
  await missing();
  find.mockImplementation(async ({ nativeId }) => entry(nativeId));
  expect(await missing()).toEqual(['b', 'x']);
  expect(find).toHaveBeenCalledTimes(4);

  // Used again and old once more: shown as it was the last time.
  await older.missing([entry('b', 'outro nome')], ['C:\\loja'], ['codex']);
  expect(await older.missing([], ['C:\\loja'], ['codex'])).toContainEqual(entry('b', 'outro nome'));
});
