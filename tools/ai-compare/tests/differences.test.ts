import { describe, expect, it } from 'vitest';
import { differences, type Piece } from '@tool/shared/differences';

const flat = (pieces: Piece[] | null) => pieces && pieces.map(({ text, changed }) => (changed ? `[${text}]` : text)).join('');
const show = (left: string, right: string) => differences(left, right).map((row) => [row.kind, flat(row.left), flat(row.right)]);

describe('diferenças entre duas respostas', () => {
  it('põe lado a lado as linhas parecidas e marca só o que mudou', () => {
    expect(show('Título\nO frete é por peso total.\nFim', 'Título\nO frete é por região.\nFim')).toEqual([
      ['same', 'Título', 'Título'],
      ['changed', expect.stringContaining('O frete é por ['), expect.stringContaining('O frete é por [')],
      ['same', 'Fim', 'Fim'],
    ]);
  });

  it('o que não tem par fica sozinho, na ordem', () => {
    expect(show('Azul claro\nUse a tabela de preços', 'Use a tabela de valores\nOutra coisa bem diferente')).toEqual([
      ['left', 'Azul claro', null],
      ['changed', 'Use a tabela de [preços]', 'Use a tabela de [valores]'],
      ['right', null, 'Outra coisa bem diferente'],
    ]);
    expect(show('a\nb', 'a')).toEqual([['same', 'a', 'a'], ['left', 'b', null]]);
  });

  it('nunca perde nem inventa texto', () => {
    const left = 'um dois três\n\nquatro cinco\nseis sete oito';
    const right = 'um dois quatro\nseis oito sete\n\nnove';
    const rows = differences(left, right);
    const side = (name: 'left' | 'right') => rows.flatMap((row) => (row[name] ? [row[name].map(({ text }) => text).join('')] : [])).join('\n');
    expect(side('left')).toBe(left);
    expect(side('right')).toBe(right);
  });

  it('não trava com textos muito longos', () => {
    const long = (word: string) => Array.from({ length: 3000 }, (_, index) => `${word} ${index}`).join('\n');
    const started = Date.now();
    expect(differences(long('a'), long('b'))).toHaveLength(6000);
    expect(Date.now() - started).toBeLessThan(5000);
  });
});
