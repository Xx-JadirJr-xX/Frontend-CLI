import { CODE_SEVERITIES, FINDING_STATUS, nameOfSource, relevant, type CodeFinding, PULL_VERDICTS } from '@platform/shared/pull';
import { decide, STAGES, type Pull, type StageId } from '@tool/shared/pull';
import { VERDICTS } from '@tool/shared/coverage';
import { escape, pageOf, plain } from '../report';

const date = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'long', timeStyle: 'short' });
const TONES = { critical: 'high', high: 'high', medium: 'medium', low: 'low' } as const;
const placeOf = ({ file, line }: CodeFinding) => (file ? `${file}${line ? `:${line}` : ''}` : '');
/** What the look was compared with. No measure can tell which version of the application was open. */
const NOTICE = 'O visual é o da aplicação que estava aberta durante a revisão. Confira se era a versão desta PR.';
const stagesOf = (pull: Pull) => (Object.keys(STAGES) as StageId[]).filter((id) => pull.stages[id].status === 'failed' || pull.stages[id].status === 'skipped').map((id) => `${STAGES[id]}: ${pull.stages[id].status === 'failed' ? 'falhou' : 'não foi feita'}. ${pull.stages[id].detail}`.trim());

const titleOf = (pull: Pull) => pull.info?.title || nameOfSource(pull.source);
const headOf = (pull: Pull) => `${nameOfSource(pull.source)}. ${date.format(pull.endedAt ?? pull.updatedAt)}. Revisado por ${pull.by.join(' e ')}.${pull.info ? ` Commit ${pull.info.headSha.slice(0, 10)}.` : ''}`;

export function pullMarkdown(pull: Pull): string {
  const result = decide(pull);
  if (!result) throw new Error('Esta PR ainda não foi revisada.');
  const lines = [`# ${PULL_VERDICTS[result.verdict]}: ${plain(titleOf(pull))}`, '', plain(headOf(pull)), '', ...result.reasons.map((reason) => `- ${plain(reason)}`), ''];
  if (pull.understanding?.summary) lines.push('## O que muda', '', plain(pull.understanding.summary), '');
  lines.push('## Código', '');
  const found = relevant(pull.findings);
  if (!found.length) lines.push(pull.stages.code.status === 'done' ? 'Nenhum achado.' : 'O código não foi revisado.', '');
  for (const finding of found) {
    lines.push(`- [ ] **${finding.id}. ${plain(finding.title)}** (${CODE_SEVERITIES[finding.severity].toLowerCase()}, ${FINDING_STATUS[finding.status].toLowerCase()})${finding.file ? `, em ${plain(placeOf(finding))}` : ''}`);
    for (const [name, text] of [['Como acontece', finding.scenario], ['Prova', finding.evidence], ['Correção', finding.fix], ['Conferência', finding.note]] as const) if (text) lines.push(`  - ${name}: ${plain(text)}`);
  }
  if (found.length) lines.push('');
  lines.push('## Visual', '');
  if (pull.visual) lines.push(plain(NOTICE), '', '| Tela do protótipo | Veredito | Por quê |', '|---|---|---|', ...pull.visual.screens.map(({ title, verdict, why }) => `| ${plain(title)} | ${VERDICTS[verdict]} | ${plain(why)} |`), '');
  else lines.push('O visual não foi revisado.', '');
  const left = stagesOf(pull);
  if (left.length) lines.push('## O que ficou de fora', '', ...left.map((text) => `- ${plain(text)}`), '');
  return `${lines.join('\n').trimEnd()}\n`;
}

/** For GitHub, where a name after `@` would call that person. */
export const pullComment = (pull: Pull) => pullMarkdown(pull).replaceAll('@', '@\u200b');

/** `screens` are the pictures of the look, already as parts of a page. */
export function pullHtml(pull: Pull, screens: string[]): string {
  const result = decide(pull);
  if (!result) throw new Error('Esta PR ainda não foi revisada.');
  const tone = { approve: 'good', comments: 'medium', reject: 'high', inconclusive: 'medium' }[result.verdict];
  const list = (items: string[]) => `<ul>${items.map((item) => `<li>${escape(item)}</li>`).join('')}</ul>`;
  const parts = [`<h2 class="${tone}">${PULL_VERDICTS[result.verdict]}</h2>`, list(result.reasons)];
  if (pull.understanding?.summary) parts.push('<h2>O que muda</h2>', `<p>${escape(pull.understanding.summary)}</p>`);
  const found = relevant(pull.findings);
  const rows = found.map((finding) => {
    const more = [['Como acontece', finding.scenario], ['Prova', finding.evidence], ['Correção', finding.fix], ['Conferência', finding.note]].flatMap(([name, text]) => (text ? [`<small>${name}: ${escape(text)}</small>`] : []));
    return `<tr><td>${finding.id}</td><td><strong>${escape(finding.title)}</strong><br>${escape(placeOf(finding))}${more.join('')}</td><td>${FINDING_STATUS[finding.status]}</td><td class="${TONES[finding.severity]}">${CODE_SEVERITIES[finding.severity]}</td></tr>`;
  });
  parts.push('<h2>Código</h2>', found.length ? `<table><thead><tr><th></th><th>Achado</th><th>Conferência</th><th>Gravidade</th></tr></thead><tbody>${rows.join('')}</tbody></table>` : `<p>${pull.stages.code.status === 'done' ? 'Nenhum achado.' : 'O código não foi revisado.'}</p>`);
  parts.push('<h2>Visual</h2>');
  if (!pull.visual) parts.push('<p>O visual não foi revisado.</p>');
  else {
    const seen = pull.visual.screens.map(({ title, verdict, why }) => `<tr><td></td><td><strong>${escape(title)}</strong><small>${escape(why)}</small></td><td class="${{ same: 'good', different: 'medium', missing: 'high', unverified: 'medium' }[verdict]}">${VERDICTS[verdict]}</td></tr>`);
    parts.push(`<p class="muted">${NOTICE}</p>`, `<table class="coverage"><tbody>${seen.join('')}</tbody></table>`, ...screens);
  }
  const left = stagesOf(pull);
  if (left.length) parts.push('<h2>O que ficou de fora</h2>', list(left));
  return pageOf(titleOf(pull), headOf(pull), parts);
}
