import type { AgentContent } from '@platform/shared/agent';
import type { ActionName, InputOf } from '../agent/actions';
import { fence } from '../ai/reply';
import type { Repository } from './repository';

/** What fits in one answer without filling the conversation. */
const MAX_TEXT = 60_000;
const MAX_LINES = 800;
const MAX_FOUND = 200;
const MAX_FILES = 1500;
/** Of minified code, the beginning says enough. */
const MAX_LINE = 1000;

/** What the agent that reviews a pull request can do: read the repository of it, and nothing else. */
export const READING = {
  async code_diff({ file }, code) {
    const diff = await code.diff(file);
    if (!diff) return 'Este arquivo não muda nesta PR.';
    return diff.length > MAX_TEXT ? `${diff.slice(0, MAX_TEXT)}\n… cortado. ${file ? 'Leia o arquivo com `code_read`.' : 'Peça um arquivo por vez.'}` : diff;
  },
  async code_read({ file, from = 1, before = false }, code) {
    const all = (await code.read(file, before)).split('\n');
    const shown: string[] = [];
    let size = 0;
    for (const line of all.slice(from - 1, from - 1 + MAX_LINES)) {
      const next = `${from + shown.length}\t${line.slice(0, MAX_LINE)}`;
      if ((size += next.length) > MAX_TEXT) break;
      shown.push(next);
    }
    const last = from - 1 + shown.length;
    return [`${file}, ${all.length} linhas`, ...shown, ...(last < all.length ? [`… continua. Leia o resto com from ${last + 1}.`] : [])].join('\n');
  },
  async code_search({ text, folder }, code) {
    const found = await code.search(text, folder);
    return [...found.slice(0, MAX_FOUND).map((line) => line.slice(0, MAX_LINE)), ...(found.length > MAX_FOUND ? [`… e mais ${found.length - MAX_FOUND}. Procure algo mais específico.`] : [])].join('\n') || 'Nada encontrado.';
  },
  async code_files({ folder }, code) {
    const files = await code.files(folder);
    return [...files.slice(0, MAX_FILES), ...(files.length > MAX_FILES ? [`… e mais ${files.length - MAX_FILES}. Peça uma pasta.`] : [])].join('\n') || 'Pasta vazia, ou que não existe.';
  },
} satisfies { [N in Extract<ActionName, `code_${string}`>]: (input: InputOf<N>, code: Repository) => Promise<string> };

export async function readCode(name: keyof typeof READING, input: unknown, code: Repository): Promise<AgentContent[]> {
  // Each one takes what its own schema says.
  const text = await (READING[name] as (input: unknown, code: Repository) => Promise<string>)(input, code);
  const { rule, wrap } = fence();
  return [{ type: 'text', text: `${rule}\n\n${wrap(text)}` }];
}
