import type { Look } from '@tool/shared/look';
import type { Rect } from '@tool/shared/model';

/** Positions in the two lists: what is on the prototype, and what stands for it in the application. */
export type Pairs = Map<number, number>;

export const normal = (text: string) => text.normalize('NFKC').replace(/\s+/g, ' ').trim().toLowerCase();
const middle = ({ x, y, width, height }: Rect) => ({ x: x + width / 2, y: y + height / 2 });
export const distance = (a: Rect, b: Rect) => Math.hypot(middle(a).x - middle(b).x, middle(a).y - middle(b).y);

/** How alike two sizes are, from 0 to 1. */
const sizeLikeness = (a: Rect, b: Rect) => (Math.min(a.width, b.width) / Math.max(a.width, b.width, 1)) * (Math.min(a.height, b.height) / Math.max(a.height, b.height, 1));

/** Share of the pairs of letters that two texts have in common, from 0 to 1. */
export function textLikeness(a: string, b: string): number {
  const [left, right] = [normal(a), normal(b)];
  if (left === right) return 1;
  if (left.length < 2 || right.length < 2) return 0;
  const counts = new Map<string, number>();
  for (let at = 0; at < left.length - 1; at += 1) counts.set(left.slice(at, at + 2), (counts.get(left.slice(at, at + 2)) ?? 0) + 1);
  let common = 0;
  for (let at = 0; at < right.length - 1; at += 1) {
    const count = counts.get(right.slice(at, at + 2)) ?? 0;
    if (count > 0) common += 1;
    if (count > 0) counts.set(right.slice(at, at + 2), count - 1);
  }
  return (2 * common) / (left.length + right.length - 2);
}

/** What something is called, when it is called anything. */
const nameOf = ({ kind, text, name }: Look) => normal(kind === 'text' ? text : kind === 'field' ? name || text : kind === 'image' ? name : '');

/** Takes the best options first, each side only once. */
function choose(options: { a: number; b: number; score: number }[], take: (a: number, b: number) => void): void {
  const [usedA, usedB] = [new Set<number>(), new Set<number>()];
  for (const { a, b } of options.sort((x, y) => y.score - x.score || x.a - y.a || x.b - y.b)) {
    if (usedA.has(a) || usedB.has(b)) continue;
    usedA.add(a);
    usedB.add(b);
    take(a, b);
  }
}

/** Everything inside each look, however deep. */
export function contents(looks: Look[]): Set<number>[] {
  const inside = looks.map(() => new Set<number>());
  // What is inside always comes later in the list.
  for (let at = looks.length - 1; at > 0; at -= 1) {
    const { parent } = looks[at]!;
    if (parent < 0) continue;
    inside[parent]!.add(at);
    for (const deeper of inside[at]!) inside[parent]!.add(deeper);
  }
  return inside;
}

/**
 * Finds what stands for what. First by what is written, which hardly ever leaves room for doubt, and
 * by the name of each control. Then boxes by what they hold, and at last the rest by where it should be,
 * judging by what was already found.
 */
export function match(reference: Look[], target: Look[]): Pairs {
  const pairs: Pairs = new Map();
  const back: Pairs = new Map();
  const pair = (a: number, b: number) => {
    pairs.set(a, b);
    back.set(b, a);
  };
  const free = (looks: Look[], used: Pairs, kind: Look['kind']) => looks.flatMap((look, at) => (look.kind === kind && !used.has(at) ? [at] : []));
  if (reference.length && target.length) pair(0, 0);

  /** Where something of the prototype should be, moved as much as the nearest thing already found. */
  const expected = (at: number): Rect => {
    const { rect } = reference[at]!;
    let best: { far: number; x: number; y: number } | null = null;
    for (const [a, b] of pairs) {
      if (a === 0) continue;
      const [from, to] = [reference[a]!.rect, target[b]!.rect];
      const far = distance(from, rect) + (reference[a]!.parent === reference[at]!.parent ? 0 : 60);
      if (!best || far < best.far) best = { far, x: to.x - from.x, y: to.y - from.y };
    }
    return best ? { ...rect, x: rect.x + best.x, y: rect.y + best.y } : rect;
  };

  // The same words. Repeated ones, such as "Editar" on every row, go in order when there are as many on both sides.
  for (const kind of ['text', 'field', 'image'] as const) {
    const named = (looks: Look[], used: Pairs) => {
      const groups = new Map<string, number[]>();
      for (const at of free(looks, used, kind)) {
        const name = nameOf(looks[at]!);
        if (name) groups.set(name, [...(groups.get(name) ?? []), at]);
      }
      return groups;
    };
    const others = named(target, back);
    const later: [number[], number[]][] = [];
    for (const [name, mine] of named(reference, pairs)) {
      const theirs = others.get(name);
      if (!theirs) continue;
      if (mine.length === theirs.length) mine.forEach((a, index) => pair(a, theirs[index]!));
      else later.push([mine, theirs]);
    }
    for (const [mine, theirs] of later) {
      const places = new Map(mine.map((a) => [a, expected(a)]));
      choose(mine.flatMap((a) => theirs.map((b) => ({ a, b, score: -distance(places.get(a)!, target[b]!.rect) }))), pair);
    }
  }

  // Controls that say what they are. A switch has no words inside, and what is near it may have moved without it.
  const controls = (looks: Look[], used: Pairs) => Map.groupBy(free(looks, used, 'box').filter((at) => looks[at]!.role !== 'generic' && normal(looks[at]!.name)), (at) => `${looks[at]!.role}|${normal(looks[at]!.name)}`);
  const theirControls = controls(target, back);
  for (const [name, mine] of controls(reference, pairs)) {
    const theirs = theirControls.get(name);
    // With one missing, only what is around them tells which.
    if (theirs?.length === mine.length) mine.forEach((a, index) => pair(a, theirs[index]!));
  }

  const [insideA, insideB] = [contents(reference), contents(target)];
  const matchBoxes = (least: number) => {
    const options: { a: number; b: number; score: number }[] = [];
    const boxes = free(target, back, 'box').map((b) => ({ b, theirs: [...insideB[b]!].filter((at) => back.has(at) && target[at]!.kind !== 'box').length }));
    for (const a of free(reference, pairs, 'box')) {
      const look = reference[a]!;
      const place = expected(a);
      const mine = [...insideA[a]!].filter((at) => pairs.has(at) && reference[at]!.kind !== 'box');
      for (const { b, theirs } of boxes) {
        const other = target[b]!;
        const common = mine.filter((at) => insideB[b]!.has(pairs.get(at)!)).length;
        const size = sizeLikeness(look.rect, other.rect);
        const near = Math.max(0, 1 - distance(place, other.rect) / 120);
        const same = look.role !== 'generic' && look.role === other.role && normal(look.name) === normal(other.name) ? 0.3 : 0;
        const holds = mine.length + theirs - common;
        // Two empty boxes are only told apart by their size and place.
        const score = holds ? (common / holds) * 0.6 + size * 0.25 + near * 0.15 + same : size * 0.5 + near * 0.5 + same - 0.1;
        if (score >= least && (holds ? common > 0 || same > 0 : near > 0)) options.push({ a, b, score });
      }
    }
    choose(options, pair);
  };
  matchBoxes(0.55);

  // What is written now differs, or never had words.
  for (const kind of ['field', 'text', 'image'] as const) {
    const options: { a: number; b: number; score: number }[] = [];
    for (const a of free(reference, pairs, kind)) {
      const look = reference[a]!;
      const place = expected(a);
      for (const b of free(target, back, kind)) {
        const other = target[b]!;
        const near = Math.max(0, 1 - distance(place, other.rect) / 80);
        // A text that got longer still begins at the same place.
        const begins = Math.max(0, 1 - Math.hypot(place.x - other.rect.x, place.y - other.rect.y) / 40);
        const around = pairs.get(look.parent) === other.parent ? 0.15 : 0;
        const role = look.role === other.role ? 0.1 : 0;
        if (kind === 'text') {
          const words = textLikeness(look.text, other.text);
          const height = look.font && other.font ? Math.min(look.font.fontSize, other.font.fontSize) / Math.max(look.font.fontSize, other.font.fontSize, 1) : Math.min(look.rect.height, other.rect.height) / Math.max(look.rect.height, other.rect.height, 1);
          const place = Math.max(near, begins);
          if (words >= 0.6 || (place > 0.4 && height > 0.6)) options.push({ a, b, score: words * 0.5 + place * 0.4 + around + role });
        } else if (kind === 'image') {
          const size = sizeLikeness(look.rect, other.rect);
          // Two pictures with different names, far from each other, are different pictures.
          if (near > 0.3 && size > 0.3) options.push({ a, b, score: near * 0.6 + size * 0.4 + around });
        } else if (near > 0.2 && (look.role === other.role || near > 0.7)) options.push({ a, b, score: near + role + around + textLikeness(look.name || look.text, other.name || other.text) * 0.5 });
      }
    }
    choose(options, pair);
  }
  // With more found inside them, boxes that were in doubt can be told.
  matchBoxes(0.45);
  return pairs;
}
