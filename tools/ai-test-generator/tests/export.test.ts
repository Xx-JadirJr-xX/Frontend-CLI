import { AstBuilder, GherkinClassicTokenMatcher, Parser } from '@cucumber/gherkin';
import { describe, expect, it } from 'vitest';
import { exportScenarios, type Exported } from '@tool/shared/export';
import { scenarioWith } from './helpers';

const awkward: Exported = {
  number: 7,
  ...scenarioWith({
    title: 'Aceita "R$ 1.000,50"; e | *não* quebra <b>\ncom duas linhas',
    kind: 'edge',
    setup: ['Dado que existe um cliente; o "João"', '- item'],
    steps: ['Quando abrir `a*b.js`', 'E digitar a, b; "c"'],
    expected: 'Então mostra "1.000,50"\nE salva; sem erro, de verdade',
    references: [{ file: 'src/a b.js', line: 3, quote: 'x' }, { file: null, line: null, quote: 'O valor,\n"mínimo"' }],
  }),
};
const plain: Exported = { number: 8, ...scenarioWith({ title: '=CMD()', steps: [], expected: '+1' }) };

/** Splits it as a spreadsheet does. */
function parseCsv(text: string): string[][] {
  const rows: string[][] = [[]];
  let cell = '';
  let inside = false;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index]!;
    if (inside) {
      if (char !== '"') cell += char;
      else if (text[index + 1] === '"') cell += text[(index += 1)];
      else inside = false;
    } else if (char === '"') inside = true;
    else if (char === ';' || char === '\n') {
      rows.at(-1)!.push(cell);
      cell = '';
      if (char === '\n') rows.push([]);
    } else if (char !== '\r') cell += char;
  }
  return rows.slice(0, -1);
}

describe('CSV', () => {
  const csv = exportScenarios('csv', 'Frete', [awkward, plain]);

  it('guarda vírgulas, aspas, ponto e vírgula e quebras de linha', () => {
    expect(csv.startsWith('\uFEFF"Código";"Título"')).toBe(true);
    const rows = parseCsv(csv.slice(1));
    expect(rows).toHaveLength(3);
    expect(rows.every((row) => row.length === 8)).toBe(true);
    expect(rows[1]).toEqual(['CT-7', awkward.title, 'Limite', 'Alta', awkward.setup.join('\n'), `1. ${awkward.steps[0]}\n2. ${awkward.steps[1]}`, awkward.expected, 'src/a b.js:3\nRequisito: O valor, "mínimo"']);
  });

  it('não deixa um texto virar fórmula', () => {
    expect(parseCsv(csv.slice(1))[2]).toMatchObject({ 1: "'=CMD()", 6: "'+1" });
  });
});

describe('Gherkin', () => {
  let id = 0;
  const parse = (text: string) => new Parser(new AstBuilder(() => String((id += 1))), new GherkinClassicTokenMatcher()).parse(text);

  it('é lido pelo analisador oficial, sem repetir as palavras-chave', () => {
    const { feature } = parse(exportScenarios('gherkin', 'Frete:\nde envio', [awkward, plain]));
    expect(feature).toMatchObject({ language: 'pt', name: 'Frete: de envio' });
    const [first, second] = feature!.children.map(({ scenario }) => scenario!);
    expect(first!.name).toBe('Aceita "R$ 1.000,50"; e | *não* quebra <b> com duas linhas');
    expect(first!.tags.map(({ name }) => name)).toEqual(['@CT-7', '@limite', '@prioridade-alta']);
    expect(first!.steps.map(({ keyword, text }) => keyword + text)).toEqual([
      'Dado existe um cliente; o "João"',
      'E - item',
      'Quando abrir `a*b.js`',
      'E digitar a, b; "c"',
      'Então mostra "1.000,50"',
      'E salva; sem erro, de verdade',
    ]);
    expect(second!.steps.map(({ keyword }) => keyword.trim())).toEqual(['Então']);
  });
});

it('Markdown mostra o texto como ele é', () => {
  expect(exportScenarios('markdown', 'Frete', [awkward])).toBe(`# Frete

## CT-7: Aceita "R$ 1.000,50"; e \\| \\*não\\* quebra \\<b\\> com duas linhas

**Tipo:** Limite · **Prioridade:** Alta

**Preparação**

- Dado que existe um cliente; o "João"
- \\- item

**Passos**

1. Quando abrir \`a*b.js\`
2. E digitar a, b; "c"

**Resultado esperado**

- Então mostra "1.000,50"
- E salva; sem erro, de verdade

**Origem:** \`src/a b.js:3\`, Requisito: O valor, "mínimo"
`);
});
