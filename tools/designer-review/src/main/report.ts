import { decisionKey, PROPERTIES, SEVERITIES, statusOf, type Finding, type Project, type Run, type ScreenResult, type Severity } from '@tool/shared/model';
import { inShort, VERDICTS, type BoardVerdict } from '@tool/shared/coverage';
import { nameOfTarget } from '@tool/shared/target';

const OPINIONS = { defect: 'defeito', content: 'só conteúdo diferente', noise: 'imperceptível' };
const date = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'long', timeStyle: 'short' });
const percent = new Intl.NumberFormat('pt-BR', { style: 'percent', maximumFractionDigits: 1 });
const ORDER: Record<Severity, number> = { high: 0, medium: 1, low: 2 };

/** What goes in a report: everything but what the user chose to ignore, the most serious first. */
function sorted(project: Project, result: ScreenResult) {
  const told = result.findings.filter((finding) => statusOf(result.screenId, finding, project.decisions) !== 'ignored').sort((a, b) => ORDER[a.severity] - ORDER[b.severity]);
  return { told, ignored: result.findings.length - told.length };
}
const commentOf = (project: Project, { screenId }: ScreenResult, finding: Finding) => project.decisions[decisionKey(screenId, finding.key)]?.comment.trim() ?? '';
const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;
const place = ({ target, reference }: Finding) => {
  const rect = target ?? reference;
  return rect ? `${Math.round(rect.x)}, ${Math.round(rect.y)}` : '';
};

/** Text from the pages must not turn into markup. */
export const plain = (text: string) => text.replace(/[\\`*_{}[\]<>|#!]/g, '\\$&').replace(/\s*\n\s*/g, ' ');

/** `coverage` is given when the report is of the whole prototype, and goes first. */
export function toMarkdown(project: Project, run: Run, coverage?: BoardVerdict[]): string {
  const lines = [`# Revisão: ${plain(project.name)}`, '', `${date.format(run.at)}. Aplicação: ${plain(nameOfTarget(project.target))}`, ''];
  if (coverage) {
    lines.push('## Cobertura', '', inShort(coverage), '');
    if (project.audit?.summary) lines.push(...project.audit.summary.split(/\n+/).flatMap((text) => [plain(text), '']));
    lines.push('| Tela do protótipo | Veredito | Por quê |', '|---|---|---|', ...coverage.map(({ board, verdict, why }) => `| ${plain(board.title)} | ${VERDICTS[verdict]} | ${plain(why)} |`), '');
  }
  for (const result of run.screens) {
    lines.push(`## ${plain(result.title)}`, '');
    if (result.error) {
      lines.push(`Não foi possível comparar: ${plain(result.error)}`, '');
      continue;
    }
    const { told, ignored } = sorted(project, result);
    lines.push(`${result.width} × ${result.height}. ${plural(told.length, 'achado', 'achados')}${ignored ? `, e ${plural(ignored, 'ignorado', 'ignorados')}` : ''}. ${plural(result.resolved.length, 'resolvido', 'resolvidos')} desde a última vez.`, '');
    if (result.summary) lines.push(plain(result.summary), '');
    for (const finding of told) {
      const comment = commentOf(project, result, finding);
      lines.push(`- [ ] **${plain(finding.subject)}**: ${plain(finding.text)} (${SEVERITIES[finding.severity].toLowerCase()}${place(finding) ? `, em ${place(finding)}` : ''}${finding.isNew ? ', novo' : ''})`);
      if (finding.opinion) lines.push(`  - IA: ${OPINIONS[finding.opinion.verdict]}. ${plain(finding.opinion.why)}`);
      if (comment) lines.push(`  - Comentário: ${plain(comment)}`);
    }
    if (told.length) lines.push('');
    if (result.notes.length) lines.push(...result.notes.map((note) => `> ${plain(note)}`), '');
  }
  return `${lines.join('\n').trimEnd()}\n`;
}

export const escape = (text: string) => text.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

const STYLE = `
body { margin: 0 auto; max-width: 1200px; padding: 40px 24px; background: #f3f4f7; color: #1c2029; font: 15px/1.5 'Segoe UI', system-ui, sans-serif; }
h1 { font-size: 28px; margin: 0; } h2 { font-size: 20px; margin: 48px 0 4px; } p { margin: 4px 0; } .muted { color: #596073; }
.sides { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin: 16px 0; } figure { margin: 0; } figcaption { font-size: 13px; color: #596073; margin-bottom: 4px; }
.shot { position: relative; border: 1px solid #d9dce4; background: #fff; } .shot img { display: block; width: 100%; }
.mark { position: absolute; box-sizing: border-box; border: 2px solid #b3302f; border-radius: 3px; } .mark b { position: absolute; top: -2px; left: -2px; transform: translate(-50%, -50%); min-width: 18px; padding: 0 4px; border-radius: 9px; background: #b3302f; color: #fff; font-size: 11px; line-height: 18px; text-align: center; }
table { width: 100%; border-collapse: collapse; background: #fff; } th, td { padding: 10px 12px; border-bottom: 1px solid #d9dce4; text-align: left; vertical-align: top; } th { font-size: 13px; color: #596073; }
td:first-child { width: 28px; color: #596073; } td:last-child { width: 80px; } small { display: block; color: #596073; }
.high { color: #b3302f; font-weight: 600; } .medium { color: #93510a; } .low { color: #596073; } .good { color: #23713f; } .coverage { margin-top: 16px; } .coverage td:last-child { width: 160px; }
@media print { body { background: #fff; } h2 { break-before: page; } }`;

/** One file with everything in it, to send to someone. `picture` gives an image as a `data:` address. */
export async function toHtml(project: Project, run: Run, picture: (screenId: string, file: string) => Promise<string>, coverage?: BoardVerdict[]): Promise<string> {
  return pageOf(project.name, `${date.format(run.at)}. Aplicação: ${nameOfTarget(project.target)}`, await screenParts(project, run, picture, coverage));
}

/** The screens, side by side, with what is different in each. */
export async function screenParts(project: Project, run: Run, picture: (screenId: string, file: string) => Promise<string>, coverage?: BoardVerdict[]): Promise<string[]> {
  const parts: string[] = [];
  if (coverage) {
    const rows = coverage.map(({ board, verdict, why }) => `<tr><td></td><td><strong>${escape(board.title)}</strong><small>${escape(why)}</small></td><td class="${{ same: 'good', different: 'medium', missing: 'high', unverified: 'medium' }[verdict]}">${VERDICTS[verdict]}</td></tr>`);
    parts.push(`<h2>Cobertura</h2><p>${escape(inShort(coverage))}</p>`, ...(project.audit?.summary ? project.audit.summary.split(/\n+/).map((text) => `<p>${escape(text)}</p>`) : []), `<table class="coverage"><tbody>${rows.join('')}</tbody></table>`);
  }
  for (const result of run.screens) {
    parts.push(`<h2>${escape(result.title)}</h2>`);
    if (result.error || !result.images) {
      parts.push(`<p class="high">Não foi possível comparar: ${escape(result.error ?? '')}</p>`);
      continue;
    }
    const { told, ignored } = sorted(project, result);
    parts.push(`<p class="muted">${result.width} × ${result.height}. ${plural(told.length, 'achado', 'achados')}${ignored ? `, e ${plural(ignored, 'ignorado', 'ignorados')}` : ''}. ${plural(result.resolved.length, 'resolvido', 'resolvidos')} desde a última vez. ${percent.format(result.difference)} da imagem é diferente.</p>`);
    if (result.summary) parts.push(`<p>${escape(result.summary)}</p>`);
    const shot = async (title: string, file: string, side: 'reference' | 'target') => {
      const data = await picture(result.screenId, file);
      const size = pngSize(data);
      const marks = told.map((finding, index) => {
        const rect = finding[side];
        const share = (value: number, whole: number) => `${((value / whole) * 100).toFixed(3)}%`;
        return rect ? `<span class="mark" style="left:${share(rect.x, size.width)};top:${share(rect.y, size.height)};width:${share(rect.width, size.width)};height:${share(rect.height, size.height)}"><b>${index + 1}</b></span>` : '';
      });
      return `<figure><figcaption>${title}</figcaption><div class="shot"><img src="${data}" alt="${title}: ${escape(result.title)}">${marks.join('')}</div></figure>`;
    };
    parts.push(`<div class="sides">${await shot('Protótipo', result.images.reference, 'reference')}${await shot('Aplicação', result.images.target, 'target')}</div>`);
    if (told.length) {
      const rows = told.map((finding, index) => {
        const comment = commentOf(project, result, finding);
        const opinion = finding.opinion ? `<small>IA: ${OPINIONS[finding.opinion.verdict]}. ${escape(finding.opinion.why)}</small>` : '';
        return `<tr><td>${index + 1}</td><td><strong>${escape(finding.subject)}</strong>${finding.isNew ? ' (novo)' : ''}<br>${escape(finding.text)}${opinion}${comment ? `<small>Comentário: ${escape(comment)}</small>` : ''}</td><td>${PROPERTIES[finding.property]}</td><td class="${finding.severity}">${SEVERITIES[finding.severity]}</td></tr>`;
      });
      parts.push(`<table><thead><tr><th></th><th>Achado</th><th>O quê</th><th>Gravidade</th></tr></thead><tbody>${rows.join('')}</tbody></table>`);
    }
    if (result.notes.length) parts.push(`<p class="muted">${result.notes.map(escape).join('<br>')}</p>`);
  }
  return parts;
}

export function pageOf(title: string, subtitle: string, parts: string[]): string {
  return `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'">
<meta name="viewport" content="width=device-width">
<title>${escape(`Revisão: ${title}`)}</title>
<style>${STYLE}</style>
</head>
<body>
<h1>${escape(title)}</h1>
<p class="muted">${escape(subtitle)}</p>
${parts.join('\n')}
</body>
</html>
`;
}

/** The marks are placed over the picture, whose size is in the first bytes. */
function pngSize(data: string): { width: number; height: number } {
  const head = Buffer.from(data.slice(data.indexOf(',') + 1, data.indexOf(',') + 65), 'base64');
  return { width: Math.max(1, head.readUInt32BE(16)), height: Math.max(1, head.readUInt32BE(20)) };
}
