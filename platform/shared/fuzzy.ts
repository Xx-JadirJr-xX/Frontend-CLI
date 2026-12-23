/** The characters of a text without case or accents. One entry for each, even for those that take two units, like emoji. */
const letters = (text: string): string[] =>
  Array.from(text, (char) => Array.from(char.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase())[0] ?? char);

const isSeparator = (char: string | undefined) => char === undefined || !/[\p{L}\p{N}]/u.test(char);

export interface Match {
  score: number;
  /** Characters of the text that matched, to highlight. Counted as `Array.from` splits it. */
  positions: number[];
}

/**
 * Finds the letters of `query` in `text`, in order but not necessarily together.
 * Prefers the start of words, letters in a row and short texts. Returns null without a match.
 */
export function fuzzyMatch(query: string, text: string): Match | null {
  const phrase = letters(query.trim());
  const source = letters(text);
  if (!phrase.length) return { score: 0, positions: [] };
  // A whole piece of the text beats letters spread over it.
  const whole = source.findIndex((_, start) => phrase.every((letter, index) => source[start + index] === letter));
  if (whole >= 0) {
    return { score: 1000 + (isSeparator(source[whole - 1]) ? 200 : 0) - source.length, positions: phrase.map((_, index) => whole + index) };
  }
  const positions: number[] = [];
  let score = 0;
  let from = 0;
  for (const letter of phrase.filter((char) => char.trim())) {
    const at = source.indexOf(letter, from);
    if (at < 0) return null;
    if (at === from && positions.length) score += 8;
    if (isSeparator(source[at - 1])) score += 12;
    positions.push(at);
    from = at + 1;
  }
  return { score: score - source.length / 10, positions };
}

/** The items that match, best first. Ties keep the order they came in. */
export function fuzzyFilter<T>(query: string, items: T[], textOf: (item: T) => string): { item: T; match: Match }[] {
  return items
    .flatMap((item) => {
      const match = fuzzyMatch(query, textOf(item));
      return match ? [{ item, match }] : [];
    })
    .sort((a, b) => b.match.score - a.match.score);
}
