import { elementsOf, type SvgElement } from './read';

const numberOf = (value: string | undefined) => {
  const number = parseFloat(value ?? '');
  return Number.isFinite(number) && !value!.trim().endsWith('%') ? number : null;
};
const round = (value: number) => String(Number(value.toFixed(3)));
const SHAPES = new Set(['path', 'line', 'rect', 'circle', 'ellipse', 'polyline', 'polygon', 'text', 'use']);

export interface Stroke {
  /** The most common one. */
  width: number;
  ends: 'round' | 'straight';
}

/** The width of each line that is drawn, with what it takes from the groups around it. null when nobody wrote it. */
function* widthsOf(element: SvgElement, stroked = false, width: number | null = null): Generator<number | null> {
  const { stroke } = element.attributes;
  const isStroked = stroke === undefined ? stroked : stroke !== 'none';
  const own = numberOf(element.attributes['stroke-width']) ?? width;
  if (SHAPES.has(element.name) && isStroked) yield own;
  for (const child of element.children) if (typeof child !== 'string') yield* widthsOf(child, isStroked, own);
}

/** null in a drawing without lines. */
export function strokeOf(root: SvgElement): Stroke | null {
  const uses = new Map<number, number>();
  for (const width of widthsOf(root)) uses.set(width ?? 1, (uses.get(width ?? 1) ?? 0) + 1);
  const most = [...uses].sort((a, b) => b[1] - a[1])[0];
  return most ? { width: most[0], ends: [...elementsOf(root)].some(({ attributes }) => attributes['stroke-linecap'] === 'round') ? 'round' : 'straight' } : null;
}

/** Every line gets thicker or thinner by the same proportion, so the thin ones go on being thin. */
export function setStrokeWidth(root: SvgElement, width: number): SvgElement {
  const times = width / (strokeOf(root)?.width || 1);
  const copy = structuredClone(root);
  // Lines whose width nobody wrote have 1. The others are not touched by what is said for all.
  const isUnsaid = [...widthsOf(root)].includes(null);
  for (const { attributes } of elementsOf(copy)) {
    const own = numberOf(attributes['stroke-width']);
    if (own !== null) attributes['stroke-width'] = round(own * times);
  }
  if (isUnsaid) copy.attributes['stroke-width'] = round(times);
  return copy;
}

export function setEnds(root: SvgElement, ends: Stroke['ends']): SvgElement {
  const copy = structuredClone(root);
  for (const { attributes } of elementsOf(copy)) {
    delete attributes['stroke-linecap'];
    delete attributes['stroke-linejoin'];
  }
  if (ends === 'round') Object.assign(copy.attributes, { 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
  return copy;
}
