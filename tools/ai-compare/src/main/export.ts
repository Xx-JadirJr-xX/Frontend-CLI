import { PROVIDERS } from '@platform/shared/provider';
import { average, formatCost, formatDate, formatDuration, formatNumber } from '@tool/shared/format';
import { describe, effortName, KINDS, STATUS_NAMES, TIE, type Answer, type Comparison } from '@tool/shared/comparison';
import { letterOf } from './judge';

const cell = (text: string) => text.replace(/\|/g, '\\|').replace(/\s*\n\s*/g, ' ');
const row = (cells: string[]) => `| ${cells.map(cell).join(' | ')} |`;
const table = (head: string[], rows: string[][]) => [row(head), row(head.map(() => '---')), ...rows.map(row)].join('\n');

/** An answer cut short can leave a block of code open, which would swallow the rest of the document. */
function closed(text: string): string {
  let open: string | null = null;
  for (const line of text.split('\n')) {
    const [, fence, rest] = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line) ?? [];
    if (!fence) continue;
    if (!open) open = fence;
    else if (fence[0] === open[0] && fence.length >= open.length && !rest!.trim()) open = null;
  }
  return open ? `${text}\n${open}` : text;
}

const quoted = (text: string) => text.split('\n').map((line) => `> ${line}`.trimEnd()).join('\n');

function facts({ provider, modelName, effort, status, spent, took }: Answer): string[] {
  return [
    `${PROVIDERS[provider].name} · ${modelName}`,
    effortName(effort),
    STATUS_NAMES[status],
    took === null ? '—' : formatDuration(took),
    spent ? formatNumber(spent.input) : '—',
    spent ? formatNumber(spent.output) : '—',
    spent ? (spent.costUsd === null ? 'não informa' : formatCost(spent.costUsd)) : '—',
  ];
}

/** The whole comparison as a document. Says nothing of where the files are on the computer. */
export function toMarkdown({ createdAt, prompt, kind, attachments, answers, verdict, judgements }: Comparison): string {
  const nameOf = (id: string | null) => {
    const answer = answers.find((item) => item.id === id);
    return answer ? describe(answer) : '—';
  };
  const decided = verdict.winner === null ? 'Ainda não escolhida.' : verdict.winner === TIE ? 'Empate.' : `**${nameOf(verdict.winner)}**`;
  return [
    '# Comparação de modelos',
    `${formatDate(createdAt)} · ${KINDS[kind]}`,
    '## Pedido',
    quoted(prompt),
    ...(attachments.length ? [`Anexos: ${attachments.map(({ name }) => `\`${name}\``).join(', ')}`] : []),
    '## Participantes',
    table(['Modelo', 'Esforço', 'Situação', 'Tempo', 'Tokens de entrada', 'Tokens de saída', 'Custo estimado'], answers.map(facts)),
    '## A melhor',
    decided,
    ...(verdict.note.trim() ? [quoted(verdict.note.trim())] : []),
    ...judgements.flatMap((judgement) => [
      `## Avaliação às cegas por ${describe(judgement)}`,
      table(
        ['Resposta', ...judgement.criteria, 'Média'],
        judgement.order.map((id, index) => [`${letterOf(index)}: ${nameOf(id)}`, ...judgement.marks[id]!.map(formatNumber), formatNumber(average(judgement.marks[id]!))]),
      ),
      `Melhor: ${judgement.best === null ? 'empate' : nameOf(judgement.best)}`,
      quoted(judgement.reason),
    ]),
    ...answers.flatMap((answer) => ['---', `## ${describe(answer)}`, ...(answer.error ? [`*${STATUS_NAMES[answer.status]}: ${cell(answer.error)}*`] : answer.status === 'stopped' ? ['*Parada antes do fim.*'] : []), ...(answer.text ? [closed(answer.text)] : [])]),
  ].join('\n\n') + '\n';
}
