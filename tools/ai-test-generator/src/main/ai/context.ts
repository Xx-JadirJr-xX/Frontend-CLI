import type { Target } from '@tool/shared/suite';
import { readProjectFile } from '../project/files';
import { diffOf } from '../project/git';
import { isSecretFile } from '../project/names';

/** Characters of the project that go in one request. */
export const BUDGET = 120_000;

export interface Context {
  text: string;
  /** Files that went only in part or only by name. */
  partial: string[];
  /** Files that are gone or are not text. */
  unread: string[];
}

/** As many whole lines as fit. With their numbers, the AI can say where something is. */
export function linesThatFit(text: string, limit: number, numbers: boolean): { text: string; complete: boolean } {
  const lines = text.replace(/\r?\n$/, '').split(/\r?\n/).map((line, index) => (numbers ? `${index + 1}| ${line}` : line));
  let size = 0;
  const end = lines.findIndex((line) => (size += line.length + 1) > limit);
  return end < 0 ? { text: lines.join('\n'), complete: true } : { text: lines.slice(0, end).join('\n'), complete: false };
}

/** Files one after the other until the budget ends. */
export async function filesContext(cwd: string, files: string[], budget: number, numbers = true): Promise<Context> {
  const context: Context = { text: '', partial: [], unread: [] };
  const blocks: string[] = [];
  let left = budget;
  for (const file of files.filter((path) => !isSecretFile(path))) {
    const content = await readProjectFile(cwd, file).catch(() => null);
    if (content === null) {
      context.unread.push(file);
      continue;
    }
    const { text, complete } = linesThatFit(content, left, numbers);
    left -= text.length;
    if (!complete) context.partial.push(file);
    blocks.push(`<arquivo caminho="${file}"${complete ? '' : ' incompleto="sim"'}>\n${text}\n</arquivo>`);
  }
  context.text = blocks.join('\n\n');
  return context;
}

/** What the target is, as the AI receives it. */
export async function targetContext(cwd: string, target: Target, numbers = true, budget = BUDGET): Promise<Context> {
  if (target.kind === 'description') return { text: `<descricao>\n${target.text}\n</descricao>`, partial: [], unread: [] };
  if (target.kind === 'files') return filesContext(cwd, target.files, budget, numbers);
  const diff = await diffOf(cwd, target.files.filter((path) => !isSecretFile(path)));
  // At most half, so the files themselves also fit.
  const shown = diff.slice(0, budget / 2);
  const files = await filesContext(cwd, target.files, budget - shown.length, numbers);
  const cut = shown.length < diff.length;
  // Deleted files are only in the comparison, and that is no failure.
  const unread = files.unread.filter((file) => !diff.includes(`--- a/${file}`));
  return { text: `<alteracoes${cut ? ' incompleto="sim"' : ''}>\n${shown}\n</alteracoes>\n\n${files.text}`, partial: cut ? [...new Set(['a comparação do Git', ...files.partial])] : files.partial, unread };
}
