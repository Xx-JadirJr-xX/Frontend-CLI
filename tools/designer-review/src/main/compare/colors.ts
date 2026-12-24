const channels = (color: string) => [1, 3, 5, 7].map((at) => (at === 7 && color.length < 9 ? 255 : parseInt(color.slice(at, at + 2), 16)));

/** Fewer steps than this, out of 255, nobody tells apart. */
const TOLERANCE = 4;

export function sameColor(a: string, b: string, tolerance = TOLERANCE): boolean {
  if (a === b) return true;
  const [left, right] = [channels(a), channels(b)];
  // What is completely clear has no colour.
  if (left[3]! < 3 && right[3]! < 3) return true;
  return left.every((value, index) => Math.abs(value - right[index]!) < tolerance);
}

const isColor = /#[0-9A-F]{6}(?:[0-9A-F]{2})?/g;

/** The same text, with colours that may differ by a little. For shadows, borders and gradients. */
export function sameStyle(a: string, b: string): boolean {
  if (a === b) return true;
  const [left, right] = [a.match(isColor) ?? [], b.match(isColor) ?? []];
  return a.replace(isColor, '#') === b.replace(isColor, '#') && left.every((color, index) => sameColor(color, right[index]!));
}

export const isClear = (color: string) => color.length === 9 && parseInt(color.slice(7), 16) < 3;
