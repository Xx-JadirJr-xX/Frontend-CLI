export const KINDS = { happy: 'Caminho feliz', edge: 'Limite', error: 'Erro', permission: 'Permissão', concurrency: 'Concorrência' } as const;
export type Kind = keyof typeof KINDS;
export const KIND_IDS = Object.keys(KINDS) as [Kind, ...Kind[]];

export const PRIORITIES = { high: 'Alta', medium: 'Média', low: 'Baixa' } as const;
export type Priority = keyof typeof PRIORITIES;
export const PRIORITY_IDS = Object.keys(PRIORITIES) as [Priority, ...Priority[]];

export const REVIEWS = { new: 'A revisar', accepted: 'Aceito', rejected: 'Recusado' } as const;
export type Review = keyof typeof REVIEWS;
export const REVIEW_IDS = Object.keys(REVIEWS) as [Review, ...Review[]];

/** What made a scenario necessary: a line of code or, without a file, a piece of the requirements. */
export interface Reference {
  file: string | null;
  line: number | null;
  /** The text found there, which still finds the place after the line has moved. */
  quote: string;
}

/** `moved` is found, in another line. The others are not. */
export type ReferenceState = 'found' | 'moved' | 'changed' | 'no-line' | 'no-file' | 'secret' | 'no-requirement';

export interface CheckedReference extends Reference {
  state: ReferenceState;
}

export const REFERENCE_PROBLEMS: Partial<Record<ReferenceState, string>> = {
  changed: 'O trecho não está mais nesta linha',
  'no-line': 'Esta linha não existe no arquivo',
  'no-file': 'Este arquivo não existe no projeto',
  secret: 'Este arquivo pode guardar chaves, e não é aberto',
  'no-requirement': 'Este texto não está na descrição',
};

/** What a scenario says, without what the tool knows about it. */
export interface ScenarioText {
  title: string;
  kind: Kind;
  priority: Priority;
  /** What has to be true before the first step. */
  setup: string[];
  steps: string[];
  expected: string;
  references: Reference[];
}

export type Outcome = 'passed' | 'failed' | 'skipped';
export const OUTCOMES: Record<Outcome, string> = { passed: 'Passou', failed: 'Falhou', skipped: 'Pulado' };

export interface ScenarioResult {
  outcome: Outcome;
  at: number;
  message: string;
}

export interface Scenario extends Omit<ScenarioText, 'references'> {
  id: number;
  /** Counts within the project and is never used again. */
  number: number;
  references: CheckedReference[];
  review: Review;
  origin: 'ai' | 'user';
  /** The files with its automated tests, written by this tool. */
  tests: string[];
  /** Of the last run that had a test for it. */
  result: ScenarioResult | null;
}

export const codeOf = (number: number): string => `CT-${number}`;

/**
 * The scenarios a test belongs to. Accepts `CT-12`, and also `ct_12` and `CT12`, for languages in
 * which the name of a test is an identifier. "product 12" is not one.
 */
export function numbersIn(name: string): number[] {
  const found = [...name.matchAll(/(?:(?<![\p{L}\p{N}])[cC][tT]|(?<=[a-z\d])CT)[-_ ]?0*(\d{1,7})(?!\d)/gu)];
  return [...new Set(found.map(([, digits]) => Number(digits)))].filter((number) => number > 0);
}

/** Small words say nothing about which scenario it is. */
const SMALL = new Set(['a', 'as', 'o', 'os', 'um', 'uma', 'de', 'da', 'do', 'das', 'dos', 'e', 'em', 'na', 'no', 'nas', 'nos', 'com', 'para', 'por', 'que', 'ao', 'the', 'of', 'to', 'in', 'an', 'and', 'with', 'for']);

/** Equal for two titles that say the same with other order, accents or small words. */
export function titleKey(title: string): string {
  const words = title.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  const telling = words.filter((word) => !SMALL.has(word));
  return [...new Set(telling.length ? telling : words)].sort().join(' ');
}

/** Leaves out those that are already there, and those that came twice. */
export function withoutRepeated<T extends { title: string }>(fresh: T[], existing: { title: string }[]): T[] {
  const known = new Set(existing.map(({ title }) => titleKey(title)));
  return fresh.filter(({ title }) => {
    const key = titleKey(title);
    if (known.has(key)) return false;
    known.add(key);
    return true;
  });
}
