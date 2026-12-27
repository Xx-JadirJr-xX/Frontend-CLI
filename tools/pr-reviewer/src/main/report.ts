import { CODE_SEVERITIES, FINDING_STATUS, nameOfSource, PULL_VERDICTS, relevant, type CodeFinding, type PullVerdict } from '@platform/shared/pull';
import { AREAS, CATEGORIES, COMMANDS, decide, DESIGN_STATUS, OUTCOMES, STAGES, type CommandRun, type Outcome, type Review, type StageId } from '@tool/shared/review';

const date = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'long', timeStyle: 'short' });
/** Written by others, and nothing of it may become a mark of the report. */
const plain = (text: string) => text.replace(/[\\`*_{}[\]<>|#!]/g, '\\$&').replace(/\s*\n\s*/g, ' ');
const escape = (text: string) => text.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
const placeOf = ({ file, line }: CodeFinding) => (file ? `${file}${line ? `:${line}` : ''}` : '');
const detailsOf = ({ scenario, evidence, fix, note }: CodeFinding) => ([['Como acontece', scenario], ['Prova', evidence], ['Correção', fix], ['Conferência', note]] as const).filter(([, text]) => text);
const runOf = ({ name, ok, code, seconds }: CommandRun) => `${COMMANDS[name]}: ${ok ? 'certo' : code === null ? 'passou do tempo' : `falhou com o código ${code}`}, em ${seconds} s`;

export const titleOf = (review: Review) => review.info?.title || nameOfSource(review.source);
const headOf = ({ source, info, by, startedAt, endedAt }: Review) => `${nameOfSource(source)}. ${date.format(endedAt ?? startedAt)}.${by.length ? ` Revisado por ${by.join(' e ')}.` : ''}${info ? ` Commit ${info.headSha.slice(0, 10)}.` : ''}`;

/** What was not covered, and why. */
export const leftOut = ({ stages, gaps, notes }: Review): string[] => [
  ...gaps,
  ...(Object.keys(STAGES) as StageId[]).filter((id) => stages[id].status === 'failed' || stages[id].status === 'skipped').map((id) => `${STAGES[id]}: ${stages[id].status === 'failed' ? 'falhou' : 'não foi feita'}. ${stages[id].detail}`.trim()),
  ...notes,
];
function resultOf(review: Review): { verdict: PullVerdict; reasons: string[] } {
  const result = decide(review);
  if (!result) throw new Error('Esta revisão ainda não terminou.');
  return result;
}

export function toMarkdown(review: Review): string {
  const { verdict, reasons } = resultOf(review);
  const { understanding, stages, scenarios, design, runs } = review;
  const lines = [`# ${PULL_VERDICTS[verdict]}: ${plain(titleOf(review))}`, '', plain(headOf(review)), '', ...reasons.map((reason) => `- ${plain(reason)}`), ''];
  if (understanding?.summary) lines.push('## O que muda', '', plain(understanding.summary), '');

  lines.push('## Cenários', '');
  if (!scenarios.length) lines.push('Nenhum cenário foi criado.');
  for (const { id, title, status, category, priority, before, steps, expected, observed, problems } of scenarios) {
    // Only what passed gets the mark.
    lines.push(`- [${status === 'passed' ? 'x' : ' '}] **${id}. ${plain(title)}** (${OUTCOMES[status].toLowerCase()}, ${CATEGORIES[category].toLowerCase()}, prioridade ${CODE_SEVERITIES[priority].toLowerCase()})`);
    if (before) lines.push(`  - Antes: ${plain(before)}`);
    steps.forEach((step, index) => lines.push(`  - ${index + 1}\\. ${plain(step.text)} (${OUTCOMES[step.status].toLowerCase()})${step.note ? `: ${plain(step.note)}` : ''}`));
    if (expected) lines.push(`  - Esperado: ${plain(expected)}`);
    if (observed) lines.push(`  - Observado: ${plain(observed)}`);
    for (const problem of problems) lines.push(`  - Problema (${CODE_SEVERITIES[problem.severity].toLowerCase()}): **${plain(problem.title)}** ${plain(problem.text)}`.trimEnd());
  }

  lines.push('', '## Código', '');
  const found = relevant(review.findings);
  if (!found.length) lines.push(stages.code.status === 'done' ? 'Nenhum achado.' : 'O código não foi revisado.');
  for (const finding of found) {
    lines.push(`- [ ] **${finding.id}. ${plain(finding.title)}** (${CODE_SEVERITIES[finding.severity].toLowerCase()}, ${FINDING_STATUS[finding.status].toLowerCase()})${finding.file ? `, em ${plain(placeOf(finding))}` : ''}`);
    for (const [name, text] of detailsOf(finding)) lines.push(`  - ${name}: ${plain(text)}`);
  }

  lines.push('', '## Visual, uso e acessibilidade', '');
  if (!design.length) lines.push('Não foi avaliado.');
  else lines.push('| Área | Critério | Resultado | O que foi visto |', '|---|---|---|---|', ...design.map(({ area, criterion, status, severity, note, fix }) => `| ${AREAS[area]} | ${plain(criterion)} | ${DESIGN_STATUS[status]}${status === 'problem' ? ` (${CODE_SEVERITIES[severity].toLowerCase()})` : ''} | ${plain([note, fix].filter(Boolean).join(' '))} |`));

  if (runs.length) lines.push('', '## Comandos', '', ...runs.map((run) => `- ${plain(run.command)}. ${runOf(run)}`));
  const left = leftOut(review);
  if (left.length) lines.push('', '## O que ficou de fora', '', ...left.map((text) => `- ${plain(text)}`));
  return `${lines.join('\n').trimEnd()}\n`;
}

/** For GitHub, where a name after `@` would call that person. */
export const toComment = (review: Review) => toMarkdown(review).replaceAll('@', '@\u200b');

const STYLE = `
body { margin: 0 auto; max-width: 1100px; padding: 40px 24px; background: #f3f4f7; color: #1c2029; font: 15px/1.5 'Segoe UI', system-ui, sans-serif; overflow-wrap: anywhere; }
h1 { font-size: 28px; margin: 0; } h2 { font-size: 20px; margin: 40px 0 8px; } p { margin: 4px 0; } .muted, small { color: #596073; } small { display: block; }
.card { margin: 10px 0; padding: 14px 18px; border: 1px solid #d9dce4; border-radius: 10px; background: #fff; } .card ol, .card ul { margin: 8px 0; padding-left: 22px; }
.pictures { display: grid; grid-template-columns: repeat(auto-fill, minmax(240px, 1fr)); gap: 12px; margin-top: 10px; } figure { margin: 0; } figcaption { font-size: 12px; color: #596073; } img { width: 100%; border: 1px solid #d9dce4; }
table { width: 100%; border-collapse: collapse; background: #fff; } th, td { padding: 10px 12px; border-bottom: 1px solid #d9dce4; text-align: left; vertical-align: top; } th { font-size: 13px; color: #596073; }
.bad { color: #b3302f; font-weight: 600; } .fair { color: #93510a; font-weight: 600; } .good { color: #23713f; font-weight: 600; }
@media print { body { background: #fff; } .card { break-inside: avoid; } }`;
const TONES = { critical: 'bad', high: 'bad', medium: 'fair', low: 'muted' } as const;
const OUTCOME_TONES: Record<Outcome, string> = { passed: 'good', failed: 'bad', blocked: 'fair', untested: 'fair', waiting: 'muted', running: 'muted' };

/** One page with everything in it. `picture` gives each one as a `data:` address, or null when it is gone. */
export async function toHtml(review: Review, picture: (name: string) => Promise<string | null>): Promise<string> {
  const { verdict, reasons } = resultOf(review);
  const { understanding, stages, scenarios, design, runs } = review;
  const list = (items: string[]) => `<ul>${items.map((item) => `<li>${escape(item)}</li>`).join('')}</ul>`;
  const row = (name: string, text: string) => (text ? `<small>${name}: ${escape(text)}</small>` : '');
  const shown = async (names: string[]) => {
    const figures = await Promise.all(names.map(async (name) => ({ name, data: await picture(name) })));
    const all = figures.flatMap(({ name, data }) => (data ? [`<figure><img src="${data}" alt="${escape(name)}"><figcaption>${escape(name)}</figcaption></figure>`] : []));
    return all.length ? `<div class="pictures">${all.join('')}</div>` : '';
  };
  const parts = [`<h2 class="${{ approve: 'good', comments: 'fair', reject: 'bad', inconclusive: 'fair' }[verdict]}">${PULL_VERDICTS[verdict]}</h2>`, list(reasons)];
  if (understanding?.summary) parts.push('<h2>O que muda</h2>', `<p>${escape(understanding.summary)}</p>`);

  parts.push('<h2>Cenários</h2>');
  if (!scenarios.length) parts.push('<p>Nenhum cenário foi criado.</p>');
  for (const { id, title, status, category, priority, before, steps, expected, observed, problems, pictures } of scenarios) {
    const done = steps.map((step) => `<li>${escape(step.text)} <span class="${OUTCOME_TONES[step.status]}">${OUTCOMES[step.status]}</span>${step.note ? `<small>${escape(step.note)}</small>` : ''}</li>`).join('');
    const seen = problems.map((problem) => `<li><span class="${TONES[problem.severity]}">${CODE_SEVERITIES[problem.severity]}</span> <strong>${escape(problem.title)}</strong> ${escape(problem.text)}</li>`).join('');
    parts.push(`<div class="card"><strong>${status === 'passed' ? '☑' : '☐'} ${escape(`${id}. ${title}`)}</strong> <span class="${OUTCOME_TONES[status]}">${OUTCOMES[status]}</span><small>${CATEGORIES[category]}, prioridade ${CODE_SEVERITIES[priority].toLowerCase()}</small>${row('Antes', before)}<ol>${done}</ol>${row('Esperado', expected)}${row('Observado', observed)}${seen ? `<ul>${seen}</ul>` : ''}${await shown(pictures)}</div>`);
  }

  parts.push('<h2>Código</h2>');
  const found = relevant(review.findings);
  if (!found.length) parts.push(`<p>${stages.code.status === 'done' ? 'Nenhum achado.' : 'O código não foi revisado.'}</p>`);
  for (const finding of found) parts.push(`<div class="card"><strong>${escape(`${finding.id}. ${finding.title}`)}</strong> <span class="${TONES[finding.severity]}">${CODE_SEVERITIES[finding.severity]}</span><small>${escape(placeOf(finding))} ${escape(finding.lens)}. ${FINDING_STATUS[finding.status]}</small>${detailsOf(finding).map(([name, text]) => row(name, text)).join('')}</div>`);

  parts.push('<h2>Visual, uso e acessibilidade</h2>');
  if (!design.length) parts.push('<p>Não foi avaliado.</p>');
  else {
    const rows = await Promise.all(design.map(async ({ area, criterion, status, severity, note, fix, pictures }) => `<tr><td>${AREAS[area]}</td><td><strong>${escape(criterion)}</strong>${row('Visto', note)}${row('Correção', fix)}${await shown(pictures)}</td><td class="${status === 'ok' ? 'good' : status === 'problem' ? TONES[severity] : 'muted'}">${DESIGN_STATUS[status]}${status === 'problem' ? `<small>${CODE_SEVERITIES[severity]}</small>` : ''}</td></tr>`));
    parts.push(`<table><thead><tr><th>Área</th><th>Critério</th><th>Resultado</th></tr></thead><tbody>${rows.join('')}</tbody></table>`);
  }
  if (runs.length) parts.push('<h2>Comandos</h2>', list(runs.map((run) => `${run.command}. ${runOf(run)}`)));
  const left = leftOut(review);
  if (left.length) parts.push('<h2>O que ficou de fora</h2>', list(left));
  return `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'">
<meta name="viewport" content="width=device-width">
<title>${escape(`Revisão: ${titleOf(review)}`)}</title>
<style>${STYLE}</style>
</head>
<body>
<h1>${escape(titleOf(review))}</h1>
<p class="muted">${escape(headOf(review))}</p>
${parts.join('\n')}
</body>
</html>
`;
}
