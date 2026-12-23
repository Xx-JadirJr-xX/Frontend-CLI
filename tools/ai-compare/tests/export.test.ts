import { describe, expect, it } from 'vitest';
import { toMarkdown } from '@tool/main/export';
import { answer, comparison, participant } from './fakes';

const [low, claude, slow] = [participant('codex', 'luna', 'low'), participant('claude', 'opus'), participant('codex', 'lento')];
const spaces = (text: string) => text.replaceAll('\u00a0', ' ');

describe('exportar', () => {
  const answers = [
    answer('a', low, '# Frete\n\n```js\nsoma()\n```', { took: 65_000, spent: { input: 1200, cached: 0, output: 34, costUsd: null } }),
    answer('b', claude, 'Por peso.', { took: 800, spent: { input: 5, cached: 0, output: 6, costUsd: 0.0125 } }),
    answer('c', slow, 'Comecei:\n\n````md\n```js\nx', { status: 'stopped', spent: null, took: null }),
    answer('d', { ...slow, effort: 'high' }, '', { status: 'failed', error: 'Limite | de uso\natingido', spent: null }),
  ];
  const judgement = { ...claude, id: 'j', at: 1, criteria: ['Correção', 'Clareza'], order: ['b', 'a'], marks: { a: [9, 8], b: [5, 6] }, best: 'a', reason: 'A outra errou.', spent: null, took: 1 };
  const text = spaces(toMarkdown(comparison('1', answers, { prompt: 'Explique\no frete', verdict: { winner: 'a', note: 'Mais completa' }, judgements: [judgement], attachments: [{ id: 'x', name: 'dados.csv', kind: 'file', path: 'C:\\pasta secreta\\dados.csv' }] })));

  it('traz o pedido, os números, o voto e as respostas como estão guardados', () => {
    expect(text).toContain('> Explique\n> o frete');
    expect(text).toContain('| Codex · Modelo luna | Leve | Concluída | 1 min 5 s | 1.200 | 34 | não informa |');
    expect(text).toMatch(/\| Claude · Modelo opus \| Padrão \| Concluída \| 0,8 s \| 5 \| 6 \| US\$ 0,013 \|/);
    expect(text).toContain('| Codex · Modelo lento | Padrão | Parada | — | — | — | — |');
    expect(text).toContain('## A melhor\n\n**Codex · Modelo luna · Leve**\n\n> Mais completa');
    expect(text).toContain('| A: Claude · Modelo opus · Padrão | 5 | 6 | 5,5 |\n| B: Codex · Modelo luna · Leve | 9 | 8 | 8,5 |');
    for (const { text: said } of answers) expect(text).toContain(said);
  });

  it('fecha o código de uma resposta cortada e não conta onde os arquivos estão', () => {
    expect(text).toContain('```js\nx\n````\n');
    expect(text).toContain('*Falhou: Limite \\| de uso atingido*');
    expect(text).not.toContain('secreta');
    expect(text).toContain('`dados.csv`');
  });
});
