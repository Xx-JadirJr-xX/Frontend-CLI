import { diffArrays, diffWordsWithSpace } from 'diff';

export interface Piece {
  text: string;
  changed: boolean;
}

/** One line of each side. null where the other has something with nothing to match. */
export interface DifferenceRow {
  kind: 'same' | 'changed' | 'left' | 'right';
  left: Piece[] | null;
  right: Piece[] | null;
}

/** How much two lines have to share to be shown as one line that changed. */
const ALIKE = 0.45;
/** Lines of one side times those of the other. Beyond this, finding pairs would freeze the page. */
const MAX_PAIRS = 40_000;

const wordsOf = (line: string) => new Set(line.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []);

function likeness(a: Set<string>, b: Set<string>): number {
  if (!a.size || !b.size) return 0;
  let common = 0;
  for (const word of a) if (b.has(word)) common += 1;
  return (2 * common) / (a.size + b.size);
}

function changedRow(left: string, right: string): DifferenceRow {
  const parts = diffWordsWithSpace(left, right);
  const side = (skip: 'added' | 'removed') => parts.filter((part) => !part[skip]).map(({ value, added, removed }) => ({ text: value, changed: added || removed }));
  return { kind: 'changed', left: side('added'), right: side('removed') };
}

/** Finds which lines of one side became which of the other, keeping the order of both. */
function pairUp(left: string[], right: string[]): DifferenceRow[] {
  const alone = (text: string, side: 'left' | 'right'): DifferenceRow => ({ kind: side, left: null, right: null, [side]: [{ text, changed: false }] });
  if (left.length * right.length > MAX_PAIRS) return [...left.map((text) => alone(text, 'left')), ...right.map((text) => alone(text, 'right'))];
  const words = { left: left.map(wordsOf), right: right.map(wordsOf) };
  const alike = left.map((_, i) => right.map((_, j) => likeness(words.left[i]!, words.right[j]!)));
  // The best total from each point on, as in the longest common subsequence.
  const best = Array.from({ length: left.length + 1 }, () => new Array<number>(right.length + 1).fill(0));
  const pair = (i: number, j: number) => (alike[i]![j]! >= ALIKE ? alike[i]![j]! + best[i + 1]![j + 1]! : -1);
  for (let i = left.length - 1; i >= 0; i -= 1) for (let j = right.length - 1; j >= 0; j -= 1) best[i]![j] = Math.max(best[i + 1]![j]!, best[i]![j + 1]!, pair(i, j));
  const rows: DifferenceRow[] = [];
  let [i, j] = [0, 0];
  while (i < left.length && j < right.length) {
    if (pair(i, j) === best[i]![j]) rows.push(changedRow(left[i++]!, right[j++]!));
    else if (best[i + 1]![j] === best[i]![j]) rows.push(alone(left[i++]!, 'left'));
    else rows.push(alone(right[j++]!, 'right'));
  }
  return [...rows, ...left.slice(i).map((text) => alone(text, 'left')), ...right.slice(j).map((text) => alone(text, 'right'))];
}

/** Two answers line by line. Answers of different models seldom have equal lines, so those that are alike go side by side. */
export function differences(left: string, right: string): DifferenceRow[] {
  const rows: DifferenceRow[] = [];
  let removed: string[] = [];
  for (const part of diffArrays(left.split('\n'), right.split('\n'))) {
    if (part.removed) {
      removed = part.value;
      continue;
    }
    rows.push(...pairUp(removed, part.added ? part.value : []));
    removed = [];
    if (!part.added) rows.push(...part.value.map((text): DifferenceRow => ({ kind: 'same', left: [{ text, changed: false }], right: [{ text, changed: false }] })));
  }
  return [...rows, ...pairUp(removed, [])];
}
