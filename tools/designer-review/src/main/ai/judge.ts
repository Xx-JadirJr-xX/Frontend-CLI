import { z } from 'zod';
import type { Finding, ScreenResult } from '@tool/shared/model';
import { fence, parseReply } from '@platform/main/reply';

/** More than this in one question, and the answer gets worse. The most serious ones go first. */
const MAX_FINDINGS = 80;

const answer = z.object({
  summary: z.string().max(3000).default(''),
  findings: z.array(z.object({ id: z.number().int(), verdict: z.enum(['defect', 'content', 'noise']), severity: z.enum(['high', 'medium', 'low']).optional().catch(undefined), why: z.string().max(1000).default('') })).max(200).default([]),
  others: z.array(z.object({ where: z.string().min(1).max(200), what: z.string().min(1).max(1000), severity: z.enum(['high', 'medium', 'low']).catch('low') })).max(20).default([]),
});

const ORDER = { high: 0, medium: 1, low: 2 };

/**
 * What the AI thinks of what was measured. It says what is a defect and what is only other content,
 * and may point out what no measure shows. It never removes a finding.
 */
export async function judge(result: ScreenResult, ask: (prompt: string) => Promise<string>): Promise<ScreenResult> {
  const measured = result.findings.filter(({ property }) => property !== 'observation').sort((a, b) => ORDER[a.severity] - ORDER[b.severity]);
  const asked = measured.slice(0, MAX_FINDINGS);
  const { rule, wrap } = fence();
  const prompt = [
    'Você revisa se uma tela pronta ficou igual ao protótipo. A primeira imagem é o protótipo, e a segunda é a aplicação de verdade.',
    rule,
    `Diferenças já medidas:\n${wrap(asked.map(({ subject, text }, index) => `${index}. ${subject}: ${text}`).join('\n') || '(nenhuma)')}`,
    [
      'Responda apenas com um JSON, em português, sem usar ferramentas:',
      '{"summary": "duas ou três frases sobre o estado da tela", "findings": [{"id": 0, "verdict": "defect" | "content" | "noise", "severity": "high" | "medium" | "low", "why": "uma frase"}], "others": [{"where": "lugar na tela", "what": "o que está diferente", "severity": "..."}]}',
      '"defect" é algo a corrigir. "content" é só outro conteúdo, como nomes, datas e números de exemplo. "noise" é uma diferença que ninguém percebe.',
      'Em "others" ponha só o que se vê nas imagens e não está na lista. Não invente medidas.',
    ].join('\n'),
  ].join('\n\n');
  const { summary, findings, others } = parseReply(await ask(prompt), answer);
  const opinions = new Map(findings.flatMap((opinion) => (asked[opinion.id] ? [[asked[opinion.id]!.key, opinion] as const] : [])));
  const seen = new Map<string, number>();
  return {
    ...result,
    summary: summary || null,
    findings: [
      ...measured.map((finding): Finding => {
        const opinion = opinions.get(finding.key);
        return opinion ? { ...finding, severity: opinion.severity ?? finding.severity, opinion: { verdict: opinion.verdict, why: opinion.why } } : finding;
      }),
      ...others.map(({ where, what, severity }): Finding => {
        const base = `observation|${where.toLowerCase().slice(0, 80)}`;
        const count = seen.get(base) ?? 0;
        seen.set(base, count + 1);
        return { key: `${base}|${count}`, property: 'observation', subject: where, text: what, expected: null, actual: null, severity, reference: null, target: null, isNew: false, opinion: null };
      }),
    ],
  };
}
