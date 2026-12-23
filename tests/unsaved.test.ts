import { describe, expect, it, vi } from 'vitest';
import { OlderPins } from '../src/main/older-pins';
import { refresh } from '../src/renderer/src/extensions/merge';
import { joinText, moveDraft } from '../src/renderer/src/session/drafts';

describe('mensagens não enviadas', () => {
  it('acompanham a conversa quando ela fecha e abre de novo', () => {
    const file = { id: 'a' } as never;
    const closed = moveDraft({ drafts: { s1: 'texto', s2: 'outro' }, attachments: { s1: [file] } }, 's1', 'codex:n1');
    expect(closed).toEqual({ drafts: { s2: 'outro', 'codex:n1': 'texto' }, attachments: { 'codex:n1': [file] } });
    expect(moveDraft(closed, 'codex:n1', 's9')).toEqual({ drafts: { s2: 'outro', s9: 'texto' }, attachments: { s9: [file] } });
    // Opening a conversation that is already open keeps what is there.
    expect(moveDraft({ drafts: { s1: 'aqui' }, attachments: {} }, 'codex:n1', 's1').drafts).toEqual({ s1: 'aqui' });
  });

  it('junta a que falhou com o que foi escrito depois', () => {
    expect(joinText('falhou', 'nova')).toBe('falhou\n\nnova');
    expect(joinText('falhou', '')).toBe('falhou');
  });
});

describe('instruções abertas', () => {
  const read = (text: string | null) => ({ provider: 'claude' as const, scope: 'project' as const, path: 'p', text, readOnly: false });
  it('não perdem de vista de onde o usuário partiu', () => {
    const open = refresh(undefined, read('um\r\n'), 'c');
    expect(open.draft).toBe('um\n');
    // Untouched: follows the disk.
    expect(refresh(open, read('dois'), 'c')).toMatchObject({ text: 'dois', draft: 'dois', disk: null });
    // Changed on both sides: the next save is still compared with the first one.
    expect(refresh({ ...open, draft: 'meu' }, read('dois'), 'c')).toMatchObject({ text: 'um\r\n', draft: 'meu', disk: { text: 'dois' } });
    expect(refresh({ ...open, draft: 'meu' }, read('um\r\n'), 'c')).toMatchObject({ draft: 'meu', disk: null });
  });
});

it('conversas fixadas continuam na lista, por mais antigas que sejam', async () => {
  const pins = ['a', 'b', 'c', 'x'].map((nativeId) => ({ provider: 'codex' as const, nativeId }));
  const find = vi.fn(async ({ nativeId }: { nativeId: string }) => {
    if (nativeId === 'x') throw new Error('apagada');
    return { provider: 'codex' as const, nativeId, title: nativeId, updatedAt: 1, cwd: nativeId === 'c' ? 'D:\\outro' : 'c:\\Loja' };
  });
  const older = new OlderPins(() => [...pins, { provider: 'claude', nativeId: 'z' }], find);
  const missing = async () => (await older.missing([pins[0]!], ['C:\\loja'], ['codex'])).map(({ nativeId }) => nativeId);
  expect(await missing()).toEqual(['b']);
  expect(await missing()).toEqual(['b']);
  expect(find).toHaveBeenCalledTimes(3);
});
