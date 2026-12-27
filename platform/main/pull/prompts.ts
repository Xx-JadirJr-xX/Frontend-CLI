import type { CodeFinding, PullInfo, Understanding } from '@platform/shared/pull';
import { fence } from '@platform/main/reply';
import findings from './skills/achados.md?raw';
import understand from './skills/entender-pr.md?raw';
import silent from './skills/lente-falhas-silenciosas.md?raw';
import screen from './skills/lente-interface.md?raw';
import logic from './skills/lente-logica.md?raw';
import data from './skills/lente-seguranca-dados.md?raw';
import tests from './skills/lente-testes-integracao.md?raw';
import rules from './skills/revisor-base.md?raw';
import verify from './skills/verificar-achado.md?raw';

/** What goes for every conversation that reads the code. */
export const base = rules;

export interface Lens {
  name: string;
  skill: string;
}
/** Each one looks for one kind of problem, in a conversation of its own. */
export const LENSES: Lens[] = [
  { name: 'Lógica', skill: logic },
  { name: 'Falhas silenciosas', skill: silent },
  { name: 'Segurança e dados', skill: data },
  { name: 'Interface', skill: screen },
  { name: 'Testes e integração', skill: tests },
];

/** A longer one is read in parts, by the agent. */
const INLINE_DIFF = 60_000;
const MAX_FILES = 300;

export interface Material {
  id: string;
  info: PullInfo;
  diff: string;
  understanding: Understanding | null;
}

/** `skills` begins with the rules that go for everything. `doing` says what the agent may use, when it is more than the code. */
export function build(skills: string[], { id, info, diff, understanding }: Material, task: string, format: string, extra?: unknown, doing?: string): string {
  const { rule, wrap } = fence();
  const files = info.files.slice(0, MAX_FILES).join('\n') + (info.files.length > MAX_FILES ? `\n… e mais ${info.files.length - MAX_FILES}. Veja com \`code_diff\`.` : '');
  return [
    ...skills,
    `# Material do PR\n\n${rule}`,
    wrap(`Título: ${info.title}\nBranch: ${info.headRef} → ${info.baseRef}\nTamanho: +${info.additions} -${info.deletions} em ${info.files.length} arquivos\nDescrição:\n${info.body.slice(0, 8000) || '(vazia)'}\n\nArquivos alterados:\n${files}`),
    ...(understanding ? [`O que outra sessão entendeu do PR:\n${wrap(JSON.stringify(understanding, null, 1))}`] : []),
    !diff ? 'O que muda está em `code_diff`.' : diff.length <= INLINE_DIFF ? `O diff:\n${wrap(diff)}` : 'O diff é grande demais para vir aqui. Leia-o arquivo por arquivo com `code_diff`.',
    ...(extra === undefined ? [] : [wrap(JSON.stringify(extra, null, 1))]),
    `# Tarefa\n\n${task}\n\nEm todas as ações, \`pull\` é ${id}. ${doing ?? 'Use só as que começam com `code_`.'}`,
    `Termine com um único bloco \`\`\`json, em português, nesta forma e sem mais nada depois:\n${format}`,
  ].join('\n\n');
}

export const understandPrompt = (material: Material) =>
  build([base, understand], material, 'Entenda este PR.', '{"summary": "duas ou três frases", "impact": "none" | "low" | "high", "behaviors": ["..."], "screens": ["..."], "risks": ["..."]}');

export const lensPrompt = (material: Material, { name, skill }: Lens) =>
  build([base, findings, skill], material, `Revise o PR usando só a lente “${name}”. As outras ficam com outros revisores.`, '{"findings": [{"severity": "critical" | "high" | "medium" | "low", "title": "...", "file": "caminho", "line": 0, "scenario": "...", "evidence": "...", "fix": "..."}], "unreviewed": [{"file": "caminho", "reason": "..."}]}');

/** `others` are what the other AI found, which someone else checks. */
export const verifyPrompt = (material: Material, found: CodeFinding[], others: CodeFinding[] = []) => {
  const told = ({ id, severity, title, file, line, scenario, evidence }: CodeFinding) => ({ id, severity, title, file, line, scenario, evidence });
  const known = others.length ? ` Os outros achados do material (${others.map(({ id }) => id).join(', ')}) estão ali só para você reconhecer cópias.` : '';
  return build([base, verify], material, `Verifique estes achados, que estão no fim do material: ${found.map(({ id }) => id).join(', ')}.${known}`, '{"results": [{"id": "A01", "verdict": "confirmed" | "refuted" | "uncertain", "severity": "critical" | "high" | "medium" | "low", "reason": "uma ou duas frases", "duplicate_of": "" }]}', [...found, ...others].map(told));
};
