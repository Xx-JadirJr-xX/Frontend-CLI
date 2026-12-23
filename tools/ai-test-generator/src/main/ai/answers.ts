import { z } from 'zod';
import { KIND_IDS, KINDS, PRIORITIES, PRIORITY_IDS, type Kind, type Priority, type ScenarioText } from '@tool/shared/scenario';

/** What could be used, and what was wrong with the rest. */
export interface Reading<T> {
  value: T;
  /** How many items could be used. */
  count: number;
  problems: string[];
}

/** From an opening bracket to the one that closes it, or null when it never closes. */
function balanced(text: string, start: number): string | null {
  let depth = 0;
  for (let index = start, quoted = false; index < text.length; index += 1) {
    const char = text[index];
    if (quoted) {
      if (char === '\\') index += 1;
      else if (char === '"') quoted = false;
    } else if (char === '"') quoted = true;
    else if (char === '{' || char === '[') depth += 1;
    else if ((char === '}' || char === ']') && (depth -= 1) === 0) return text.slice(start, index + 1);
  }
  return null;
}

/**
 * Finds the JSON in an answer that may have text around it. An AI may also comment on what it reads, or
 * answer twice, so the last one that begins a line is tried first.
 */
export function findJson(answer: string): unknown {
  const atLineStart = [...answer.matchAll(/^[ \t]*(?=[{[])/gm)].map((match) => match.index + match[0].length).reverse().slice(0, 200);
  // The largest that can be read: the others are pieces of it.
  let found: { value: unknown; size: number; end: number } | null = null;
  let failure = 'A resposta não tem um JSON.';
  for (const start of [...atLineStart, answer.indexOf('{'), answer.lastIndexOf('{"')]) {
    const text = start < 0 ? null : balanced(answer, start);
    if (!text) continue;
    const end = start + text.length;
    // An answer that came before, whole and apart, was replaced by the later one.
    if (found && end < found.end) continue;
    try {
      const value: unknown = JSON.parse(text);
      if (!found || text.length > found.size) found = { value, size: text.length, end };
    } catch (error) {
      failure = `O JSON não pôde ser lido: ${(error as Error).message}`;
    }
  }
  if (!found) throw new Error(failure);
  return found.value;
}

const plain = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();

/** By its id or by its name in Portuguese, which is what some models answer with. */
const oneOf = <T extends string>(ids: readonly T[], names: Record<T, string>) =>
  z.string().transform((value, context): T => {
    const found = ids.find((id) => plain(id) === plain(value) || plain(names[id]) === plain(value));
    if (found) return found;
    context.addIssue({ code: 'custom', message: `"${value.slice(0, 40)}" não é um de: ${ids.join(', ')}` });
    return z.NEVER;
  });

const text = z.string().trim().max(4000);
const sentence = text.transform((value) => value.replace(/\s+/g, ' '));
/** A list of sentences, even when it came as one of them. */
const sentences = z.preprocess((value) => (typeof value === 'string' ? value.split('\n') : (value ?? [])), z.array(sentence).max(60)).transform((list) => list.filter(Boolean));

const reference = z
  .object({ arquivo: z.string().max(1000).nullish(), linha: z.coerce.number().int().positive().nullish().catch(null), trecho: z.string().max(4000).nullish() })
  .transform(({ arquivo, linha, trecho }) => ({
    file: arquivo?.trim().replaceAll('\\', '/').replace(/^\.\//, '') || null,
    line: linha ?? null,
    // Some models copy the number of the line along with its text.
    quote: (trecho ?? '').trim().replace(/^\d+\| ?/, '').slice(0, 500),
  }));

const scenario = z
  .object({
    titulo: sentence.pipe(z.string().min(1).max(300)),
    tipo: oneOf<Kind>(KIND_IDS, KINDS),
    prioridade: oneOf<Priority>(PRIORITY_IDS, PRIORITIES).default('medium'),
    preparacao: sentences,
    passos: sentences,
    esperado: z.preprocess((value) => (Array.isArray(value) ? value.join('\n') : value), text.pipe(z.string().min(1))),
    origem: z.preprocess((value) => (Array.isArray(value) ? value : value ? [value] : []), z.array(z.unknown()).max(20)),
  })
  .transform(({ titulo, tipo, prioridade, preparacao, passos, esperado, origem }): ScenarioText => ({
    title: titulo,
    kind: tipo,
    priority: prioridade,
    setup: preparacao,
    steps: passos,
    expected: esperado,
    // A bad reference is no reason to lose the scenario.
    references: origem.flatMap((value) => {
      const { data } = reference.safeParse(value);
      return data && (data.file || data.quote) ? [data] : [];
    }),
  }));

const explain = (error: z.ZodError) => error.issues.slice(0, 3).map(({ path, message }) => `${path.join('.') || 'item'}: ${message}`).join('; ');

/** Takes the list from the object that was asked for, or an answer that is only the list. */
function listIn(value: unknown, key: string): unknown[] {
  const list = Array.isArray(value) ? value : (value as Record<string, unknown> | null)?.[key];
  if (!Array.isArray(list)) throw new Error(`Falta a lista "${key}".`);
  return list;
}

/** Reads each item on its own: one that is wrong does not take the others with it. */
function readEach<T>(items: unknown[], schema: z.ZodType<T>, name: string): Reading<T[]> {
  const value: T[] = [];
  const problems: string[] = [];
  items.forEach((item, index) => {
    const result = schema.safeParse(item);
    if (result.success) value.push(result.data);
    else problems.push(`${name} ${index + 1}: ${explain(result.error)}`);
  });
  return { value, count: value.length, problems };
}

/** Fails when there is nothing to use. An empty list is a valid answer. */
export function readScenarios(answer: string): Reading<ScenarioText[]> {
  const reading = readEach(listIn(findJson(answer), 'cenarios'), scenario, 'cenário');
  if (!reading.value.length && reading.problems.length) throw new Error(reading.problems.slice(0, 5).join('\n'));
  return reading;
}

const file = z.object({ caminho: z.string().min(1).max(1000), conteudo: z.string().min(1).max(500_000) }).transform(({ caminho, conteudo }) => ({ path: caminho, content: conteudo }));

export interface AnsweredFiles {
  files: { path: string; content: string }[];
  notes: string;
}

export function readFiles(answer: string): Reading<AnsweredFiles> {
  const found = findJson(answer);
  const { value: files, problems } = readEach(listIn(found, 'arquivos'), file, 'arquivo');
  if (!files.length && problems.length) throw new Error(problems.slice(0, 5).join('\n'));
  const notes = (found as { observacoes?: unknown }).observacoes;
  return { value: { files, notes: typeof notes === 'string' ? notes.trim().slice(0, 4000) : '' }, count: files.length, problems };
}
