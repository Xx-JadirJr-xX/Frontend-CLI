import { codeOf, KINDS, PRIORITIES, type Reference, type Scenario, type ScenarioText } from './scenario';

export const FORMATS = {
  markdown: { name: 'Markdown', extension: 'md' },
  csv: { name: 'CSV', extension: 'csv' },
  gherkin: { name: 'Gherkin', extension: 'feature' },
} as const;
export type Format = keyof typeof FORMATS;
export const FORMAT_IDS = Object.keys(FORMATS) as [Format, ...Format[]];

export type Exported = Pick<Scenario, 'number'> & ScenarioText;

const oneLine = (text: string) => text.replace(/\s+/g, ' ').trim();
const linesOf = (text: string) => text.split(/\r\n|\r|\n/).map(oneLine).filter(Boolean);
const placeOf = ({ file, line, quote }: Reference) => (file ? `${file}${line ? `:${line}` : ''}` : `Requisito: ${oneLine(quote)}`);

/** Text that would become formatting is escaped. What is between backticks already shows as it is. */
function markdownText(text: string): string {
  return oneLine(text)
    .split(/(`[^`]+`)/)
    .map((part, index) => (index % 2 ? part : part.replace(/[\\*[\]<>|~]/g, '\\$&').replace(/(?<![\p{L}\p{N}])_|_(?![\p{L}\p{N}])/gu, '\\_')))
    .join('')
    .replace(/^(\d+)([.)] )/, '$1\\$2')
    .replace(/^([#+-])/, '\\$1');
}

const codeSpan = (text: string) => {
  const fence = '`'.repeat(Math.max(0, ...[...text.matchAll(/`+/g)].map(([run]) => run.length)) + 1);
  return fence.length > 1 ? `${fence} ${text} ${fence}` : `\`${text}\``;
};

function toMarkdown(title: string, scenarios: Exported[]): string {
  const blocks = scenarios.map((scenario) => {
    const list = (items: string[], mark: (index: number) => string) => items.map((item, index) => `${mark(index)} ${markdownText(item)}`).join('\n');
    const expected = linesOf(scenario.expected);
    return [
      `## ${codeOf(scenario.number)}: ${markdownText(scenario.title)}`,
      `**Tipo:** ${KINDS[scenario.kind]} · **Prioridade:** ${PRIORITIES[scenario.priority]}`,
      ...(scenario.setup.length ? [`**Preparação**`, list(scenario.setup, () => '-')] : []),
      ...(scenario.steps.length ? [`**Passos**`, list(scenario.steps, (index) => `${index + 1}.`)] : []),
      ...(expected.length ? [`**Resultado esperado**`, expected.length > 1 ? list(expected, () => '-') : markdownText(expected[0]!)] : []),
      ...(scenario.references.length ? [`**Origem:** ${scenario.references.map((reference) => (reference.file ? codeSpan(placeOf(reference)) : markdownText(placeOf(reference)))).join(', ')}`] : []),
    ].join('\n\n');
  });
  return `${[`# ${markdownText(title)}`, ...blocks].join('\n\n')}\n`;
}

/** Excel runs a cell that begins like this, and the text comes from an AI. */
const csvCell = (text: string) => `"${(/^[=+\-@\t\r]/.test(text) ? `'${text}` : text).replaceAll('"', '""')}"`;

function toCsv(scenarios: Exported[]): string {
  const numbered = (items: string[]) => items.map((item, index) => `${index + 1}. ${item}`).join('\n');
  const rows = [
    ['Código', 'Título', 'Tipo', 'Prioridade', 'Preparação', 'Passos', 'Resultado esperado', 'Origem'],
    ...scenarios.map((scenario) => [
      codeOf(scenario.number),
      scenario.title,
      KINDS[scenario.kind],
      PRIORITIES[scenario.priority],
      scenario.setup.join('\n'),
      numbered(scenario.steps),
      scenario.expected,
      scenario.references.map(placeOf).join('\n'),
    ]),
  ];
  // The mark at the start is how Excel knows it is UTF-8.
  return `\uFEFF${rows.map((row) => row.map(csvCell).join(';')).join('\r\n')}\r\n`;
}

/** The step already brings its own keyword, whatever the AI or the user wrote. */
const withoutKeyword = (text: string) => oneLine(text).replace(/^(?:dad[oa]s?|quando|então|entao|e|mas)\s+(?:que\s+)?(?=\S)/i, '');

function toGherkin(title: string, scenarios: Exported[]): string {
  const steps = (keyword: string, items: string[]) =>
    items.map(withoutKeyword).filter(Boolean).map((item, index) => `    ${index ? 'E' : keyword} ${item}`);
  const tag = (text: string) => `@${text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
  const blocks = scenarios.map((scenario) =>
    [
      `  @${codeOf(scenario.number)} ${tag(KINDS[scenario.kind])} ${tag(`prioridade ${PRIORITIES[scenario.priority]}`)}`,
      `  Cenário: ${oneLine(scenario.title)}`,
      ...steps('Dado', scenario.setup),
      ...steps('Quando', scenario.steps),
      ...steps('Então', linesOf(scenario.expected)),
    ].join('\n'),
  );
  return `${['# language: pt', `Funcionalidade: ${oneLine(title)}`, '', blocks.join('\n\n')].join('\n')}\n`;
}

export function exportScenarios(format: Format, title: string, scenarios: Exported[]): string {
  if (format === 'csv') return toCsv(scenarios);
  return format === 'markdown' ? toMarkdown(title, scenarios) : toGherkin(title, scenarios);
}
