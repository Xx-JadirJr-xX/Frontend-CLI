import { describe, expect, it } from 'vitest';
import type { Draft } from '@tool/shared/comparison';
import { afterSending, losesDraft } from '@tool/renderer/draft';
import { nextParticipant, withEnough } from '@tool/renderer/participants';
import { participant } from './fakes';

const file = (id: string) => ({ id, name: id, kind: 'file' as const, path: id });
const draft = (prompt: string, ...files: string[]): Draft => ({ prompt, kind: 'code', attachments: files.map(file), participants: [], criteria: [] });

describe('o rascunho', () => {
  it('depois de enviar, fica o que mudou enquanto a comparação começava', () => {
    expect(afterSending(draft('Pedido', 'a'), draft('Pedido', 'a'))).toEqual({ prompt: '', attachments: [] });
    expect(afterSending(draft('Pedido e mais', 'a', 'b'), draft('Pedido', 'a'))).toEqual({ prompt: 'Pedido e mais', attachments: [file('b')] });
  });

  it('repetir só pergunta quando algo não enviado se perderia', () => {
    const old = { prompt: 'Antigo', attachments: [file('a')] };
    expect([draft(''), draft('  '), draft('Antigo'), draft('Antigo', 'a')].map((now) => losesDraft(now, old))).toEqual([false, false, false, false]);
    expect([draft('Novo'), draft('', 'b'), draft('Antigo', 'a', 'b')].map((now) => losesDraft(now, old))).toEqual([true, true, true]);
  });
});

describe('sugerir participantes', () => {
  const model = (id: string, efforts: string[] = [], isDefault = false) => ({ id, name: `Modelo ${id}`, description: '', efforts, isDefault });

  it('uma de cada IA, depois outros modelos e só então outros esforços', () => {
    const models = { claude: [model('default', [], true), model('c'), model('d')], codex: [model('x', ['low'], true)] };
    const two = withEnough([], models);
    expect(two).toEqual([participant('claude', 'c'), participant('codex', 'x')]);
    const third = nextParticipant([...two, participant('codex', 'x', 'low')], models);
    expect(third).toEqual(participant('claude', 'd'));
    const all = [...two, participant('codex', 'x', 'low'), third!];
    expect(nextParticipant(all, models)).toBe(null);
    // Without a list, the CLI chooses.
    expect(withEnough([], { codex: [] })).toMatchObject([{ model: null, modelName: 'Padrão do CLI' }]);
    expect(withEnough([], {})).toEqual([]);
  });
});
