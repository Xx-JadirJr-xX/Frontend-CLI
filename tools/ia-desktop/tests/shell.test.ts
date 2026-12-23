import { describe, expect, it } from 'vitest';
import { fuzzyFilter, fuzzyMatch } from '@platform/shared/fuzzy';
import { matchesShortcut } from '@platform/renderer/shell/shortcuts';

describe('busca aproximada', () => {
  it('ignora acentos e maiúsculas, e marca as letras certas', () => {
    expect(fuzzyMatch('configuracoes', 'Abrir Configurações')!.positions[0]).toBe(6);
    expect(fuzzyMatch('ncv', 'Nova conversa')!.positions).toEqual([0, 5, 8]);
    expect(fuzzyMatch('xyz', 'Nova conversa')).toBeNull();
  });

  it('trata emojis como um caractere só', () => {
    expect(fuzzyMatch('😀', '😁')).toBeNull();
    expect(fuzzyMatch('ok', '😀 ok')!.positions).toEqual([2, 3]);
  });

  it('prefere trechos inteiros, começo de palavra e textos curtos', () => {
    const order = (query: string, ...items: string[]) => fuzzyFilter(query, items, (item) => item).map(({ item }) => item);
    expect(order('git', 'g-i-t longe', 'Digitar', 'Abrir Git', 'Git')).toEqual(['Git', 'Abrir Git', 'Digitar', 'g-i-t longe']);
    expect(order('', 'b', 'a')).toEqual(['b', 'a']);
  });
});

describe('atalhos', () => {
  const key = (key: string, extra = {}) => ({ key, code: '', ctrlKey: true, shiftKey: false, altKey: false, metaKey: false, ...extra });

  it('exige exatamente as teclas do atalho', () => {
    expect(matchesShortcut(key('P', { shiftKey: true }), 'Ctrl+Shift+P')).toBe(true);
    expect(matchesShortcut(key('p'), 'Ctrl+Shift+P')).toBe(false);
    expect(matchesShortcut(key('b', { altKey: true }), 'Ctrl+B')).toBe(false);
    // The same key on Brazilian and American keyboards.
    expect(matchesShortcut(key("'", { code: 'Backquote' }), "Ctrl+'")).toBe(true);
    expect(matchesShortcut(key('`', { code: 'Backquote' }), "Ctrl+'")).toBe(true);
  });
});
