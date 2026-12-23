import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { judge } from '../src/main/ai/judge';
import { navigate } from '../src/main/ai/navigate';
import { fence, parseReply } from '../src/main/ai/reply';
import { needsConsent } from '../src/main/ai/risk';
import { isSerious } from '../src/shared/risk';
import type { Control } from '../src/main/browser/schema';
import type { Target } from '../src/main/target';
import type { Finding, Locator, ScreenResult, StepAction } from '../src/shared/model';

const locator = (name: string, role = 'button'): Locator => ({ role, name, text: name, path: 'a', x: 1, y: 1 });
const control = (name: string, change: Partial<Control> = {}): Control => ({ ...locator(name, change.role), kind: 'press', value: '', options: [], link: '', submits: false, near: true, ...change });
const click = (name: string): StepAction => ({ do: 'click', on: locator(name) });

describe('o que pede licença', () => {
  it.each(['Comprar agora', 'Excluir', 'Remover do carrinho', 'Sair', 'Encerrar sessão', 'Finalizar compra', 'Delete', 'Sign out', 'Cancelar assinatura'])('sério: %s', (name) => {
    expect(isSerious(click(name))).toBe(true);
  });
  it.each(['Ver compras', 'Pagamentos', 'Cancelar', 'Assinaturas', 'Abrir menu', 'Saída de estoque', 'Próximo'])('comum: %s', (name) => {
    expect(isSerious(click(name))).toBe(false);
  });

  it('formulários, envios e outros sites', () => {
    const ask = (name: string, change?: Partial<Control>) => needsConsent(click(name), control(name, change), 'https://loja.test/pedidos');
    expect(ask('Continuar', { submits: true })).toContain('formulário');
    expect(ask('Enviar mensagem')).toContain('enviar');
    expect(ask('Ajuda', { link: 'https://outro.test/' })).toBe('Leva a outro site: outro.test.');
    expect(ask('Pedidos', { link: 'https://loja.test/x' })).toBeNull();
    expect(needsConsent({ do: 'press', key: 'Enter' }, null, 'https://loja.test')).toContain('Enter');
    expect(needsConsent({ do: 'press', key: 'Escape' }, null, 'https://loja.test')).toBeNull();
  });
});

it('acha o JSON na resposta, e reclama quando não há', () => {
  const schema = z.object({ a: z.number() });
  expect([parseReply('{"a":1}', schema).a, parseReply('Claro!\n```json\n{"a": 2}\n```\nPronto.', schema).a, parseReply('Segue: {"a":3}. Certo?', schema).a]).toEqual([1, 2, 3]);
  expect(() => parseReply('não sei', schema)).toThrow('não respondeu no formato');
  expect(() => parseReply('{"a":"x"}', schema)).toThrow('não respondeu no formato');
});

it('cada pergunta marca o texto da página de um jeito', () => {
  const [one, two] = [fence(), fence()];
  expect(one.wrap('x')).not.toBe(two.wrap('x'));
  expect(one.rule).toContain(/<(pagina-\w+)>/.exec(one.wrap('x'))![1]!);
});

describe('procurar o caminho', () => {
  /** A page that only counts what was done to it. */
  const setup = (controls: Control[], replies: object[], permits = true) => {
    const done: StepAction[] = [];
    const prompts: string[] = [];
    const asked: string[] = [];
    let id = 0;
    const target = { controls: async () => controls, glance: async () => Buffer.from(''), place: () => 'https://loja.test/', act: async (step: StepAction) => (done.push(step), null) } as unknown as Target;
    const start = () =>
      navigate({
        target, goal: 'A lista', newId: () => String(++id), onStep: () => {},
        ask: async (prompt) => (prompts.push(prompt), JSON.stringify(replies[prompts.length - 1] ?? { action: 'done' })),
        consent: async (_step, why) => (asked.push(why), permits),
      });
    return { start, done, prompts, asked };
  };

  it('uma senha nunca é digitada pela IA nem mostrada a ela', async () => {
    const { start, done, prompts } = setup([control('Senha', { role: 'textbox', kind: 'secret' })], [{ action: 'type', element: 0, text: '1234' }, { action: 'give_up', why: 'precisa entrar' }]);
    await expect(start()).rejects.toThrow('precisa entrar');
    expect(done).toEqual([]);
    expect(prompts[1]).toContain('Senhas e códigos são digitados só pelo usuário');
  });

  it('sem licença, não acontece', async () => {
    const { start, done, asked } = setup([control('Excluir conta')], [{ action: 'click', element: 0 }]);
    const refused = setup([control('Excluir conta')], [{ action: 'click', element: 0 }], false);
    expect(await refused.start()).toEqual([]);
    expect(refused.done).toEqual([]);
    // With consent it does, and is asked about again when it repeats.
    expect((await start()).map(({ risky }) => risky)).toEqual([true]);
    expect([done.length, asked.length]).toEqual([1, 1]);
  });

  it('elementos e opções que não existem são recusados', async () => {
    const { start, done, prompts } = setup([control('Cidade', { role: 'combobox', kind: 'select', options: ['Recife'] })], [{ action: 'click', element: 7 }, { action: 'select', element: 0, text: 'Marte' }, { action: 'select', element: 0, text: 'Recife' }]);
    await start();
    expect(done).toEqual([{ do: 'select', on: { role: 'combobox', name: 'Cidade', text: 'Cidade', path: 'a', x: 1, y: 1 }, value: 'Recife' }]);
    expect(prompts[2]).toMatch(/não está na lista[\s\S]*Essa opção não existe/);
  });

  it('desiste depois de muitos passos', async () => {
    const { start } = setup([control('Próximo')], Array.from({ length: 30 }, () => ({ action: 'click', element: 0 })));
    await expect(start()).rejects.toThrow('não chegou lá em 20 passos');
  });
});

it('a opinião muda a gravidade, e nunca tira um achado', async () => {
  const finding = (key: string, text: string): Finding => ({ key, property: 'text', subject: 'Texto', text, expected: 'a', actual: 'b', severity: 'high', reference: null, target: null, isNew: false, opinion: null });
  const result = { findings: [finding('a', 'um'), finding('b', 'dois'), { ...finding('observation|velha|0', 'de antes'), property: 'observation' }] } as unknown as ScreenResult;
  const judged = await judge(result, async () => JSON.stringify({ summary: 'Ok', findings: [{ id: 1, verdict: 'content', severity: 'low', why: 'exemplo' }, { id: 50, verdict: 'noise' }], others: [{ where: 'Topo', what: 'Mais claro', severity: 'estranha' }] }));
  expect(judged.findings.map(({ key, severity, opinion }) => [key, severity, opinion?.verdict ?? null])).toEqual([['a', 'high', null], ['b', 'low', 'content'], ['observation|topo|0', 'low', null]]);
  expect(judged.summary).toBe('Ok');
});
