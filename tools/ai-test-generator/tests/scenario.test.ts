import { describe, expect, it } from 'vitest';
import { linesThatFit } from '@tool/main/ai/context';
import { findJson, readFiles, readScenarios } from '@tool/main/ai/answers';
import { numbersIn, titleKey, withoutRepeated } from '@tool/shared/scenario';

describe('o código no nome do teste', () => {
  it.each([
    ['CT-12 recusa', [12]],
    ['[ct-012] recusa', [12]],
    ['test_ct_12_recusa', [12]],
    ['ct12RecusaCupom', [12]],
    ['deveCT12Recusar', [12]],
    ['Loja.Frete.CT12_Recusa', [12]],
    ['CT-1 e CT-2, CT-1', [1, 2]],
    ['product 12', []],
    ['direct-3', []],
    ['aceita 12 itens', []],
    ['CT-0', []],
    ['CT-12345678', []],
  ])('%s', (name, numbers) => expect(numbersIn(name)).toEqual(numbers));
});

describe('repetidos', () => {
  it('reconhece o mesmo título com outra ordem, acento ou palavra pequena', () => {
    expect(titleKey('Recusa o cupom vencido')).toBe(titleKey('recusa cupom VENCÍDO.'));
    const fresh = [{ title: 'Cupom vencido: recusa' }, { title: 'Aceita 10 itens' }, { title: 'Aceita os 10 itens' }, { title: 'Aceita 11 itens' }];
    expect(withoutRepeated(fresh, [{ title: 'Recusa o cupom vencido' }]).map(({ title }) => title)).toEqual(['Aceita 10 itens', 'Aceita 11 itens']);
  });

  it('não confunde o válido com o inválido, nem títulos só de palavras pequenas', () => {
    expect(titleKey('Entrar com senha válida')).not.toBe(titleKey('Entrar com senha inválida'));
    expect(titleKey('a e o')).not.toBe(titleKey('de um'));
  });
});

const good = { titulo: ' Soma  1 e 2 ', tipo: 'happy', prioridade: 'high', preparacao: [], passos: ['Somar'], esperado: '3', origem: [{ arquivo: '.\\src\\a.js', linha: '4', trecho: '4| return a + b' }] };

describe('a resposta da IA', () => {
  it.each([
    ['só o JSON', JSON.stringify({ cenarios: [good] })],
    ['em um bloco', `Aqui está:\n\n\`\`\`json\n${JSON.stringify({ cenarios: [good] }, null, 2)}\n\`\`\`\nEspero que ajude {de verdade}.`],
    ['com texto em volta', `Claro! ${JSON.stringify({ cenarios: [good] })} Pronto.`],
    ['só a lista', JSON.stringify([good])],
    ['com comentários que têm chaves', `Vou ler {tudo}.\n\n{isto} não é JSON\n\n${JSON.stringify({ cenarios: [good] }, null, 2)}\n\nPronto {fim}.`],
    ['dada duas vezes', `${JSON.stringify({ cenarios: [{ ...good, titulo: 'antes' }, good, good] })}\n\n${JSON.stringify({ cenarios: [good] })}`],
  ])('é lida: %s', (_, answer) => {
    const { value, problems } = readScenarios(answer);
    expect(problems).toEqual([]);
    expect(value).toEqual([{ title: 'Soma 1 e 2', kind: 'happy', priority: 'high', setup: [], steps: ['Somar'], expected: '3', references: [{ file: 'src/a.js', line: 4, quote: 'return a + b' }] }]);
  });

  it('aceita variações sem importância', () => {
    const { value } = readScenarios(JSON.stringify({ cenarios: [{ titulo: 'x', tipo: 'Permissão', passos: 'abrir\nsalvar', esperado: ['um', 'dois'], origem: { arquivo: null, linha: null, trecho: 'regra' } }] }));
    expect(value[0]).toMatchObject({ kind: 'permission', priority: 'medium', steps: ['abrir', 'salvar'], expected: 'um\ndois', references: [{ file: null, line: null, quote: 'regra' }] });
    expect(readScenarios(JSON.stringify({ cenarios: [{ ...good, origem: ['texto solto', { linha: -3, arquivo: 'a.js' }] }] })).value[0]!.references).toEqual([{ file: 'a.js', line: null, quote: '' }]);
  });

  it('um cenário ruim não leva os outros', () => {
    const { value, problems } = readScenarios(JSON.stringify({ cenarios: [good, { ...good, titulo: '' }, { ...good, tipo: 'estranho' }, null] }));
    expect(value).toHaveLength(1);
    expect(problems).toHaveLength(3);
    expect(problems[1]).toContain('estranho');
  });

  it.each([['texto', 'Não consegui.'], ['JSON quebrado', '{"cenarios": [{'], ['outra forma', '{"itens": []}'], ['nada que sirva', '{"cenarios": [{}]}']])('explica quando não serve: %s', (_, answer) => {
    expect(() => readScenarios(answer)).toThrow();
  });

  it('uma lista vazia é uma resposta', () => {
    expect(readScenarios('{"cenarios": []}')).toEqual({ value: [], count: 0, problems: [] });
  });

  it('lê os arquivos de teste, com o código intacto', () => {
    const content = 'test("a", () => {\n  const x = `{"b": [1]}`;\n});\n```\n';
    expect(readFiles(JSON.stringify({ arquivos: [{ caminho: 'a.test.js', conteudo: content }, { caminho: 'b.js' }], observacoes: 'ok' }))).toMatchObject({ value: { files: [{ path: 'a.test.js', content }], notes: 'ok' }, count: 1, problems: [expect.any(String)] });
    expect(findJson('```json\n{"a": 1}\n```')).toEqual({ a: 1 });
  });
});

it('corta arquivos em linhas inteiras', () => {
  expect(linesThatFit('um\r\ndois\n', 100, true)).toEqual({ text: '1| um\n2| dois', complete: true });
  expect(linesThatFit('um\ndois\ntres', 9, true)).toEqual({ text: '1| um', complete: false });
  expect(linesThatFit('um\ndois', 100, false).text).toBe('um\ndois');
});
