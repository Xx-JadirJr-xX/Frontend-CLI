import { elementsOf, type SvgElement } from './read';

const numberOf = (value: string | undefined) => {
  const number = parseFloat(value ?? '');
  return Number.isFinite(number) && !value!.trim().endsWith('%') ? number : null;
};
const round = (value: number) => String(Number(value.toFixed(3)));
const hasStroke = (element: SvgElement) => element.attributes.stroke !== undefined && element.attributes.stroke !== 'none';

export interface Stroke {
  /** The most common one. */
  width: number;
  ends: 'round' | 'straight';
}

/** null in a drawing without lines. */
export function strokeOf(root: SvgElement): Stroke | null {
  const elements = [...elementsOf(root)];
  if (!elements.some(hasStroke)) return null;
  const uses = new Map<number, number>();
  for (const { attributes } of elements) {
    const width = numberOf(attributes['stroke-width']);
    if (width) uses.set(width, (uses.get(width) ?? 0) + 1);
  }
  const [width] = [...uses].sort((a, b) => b[1] - a[1])[0] ?? [1];
  return { width, ends: elements.some(({ attributes }) => attributes['stroke-linecap'] === 'round') ? 'round' : 'straight' };
}

/** Every line gets thicker or thinner by the same proportion, so the thin ones go on being thin. */
export function setStrokeWidth(root: SvgElement, width: number): SvgElement {
  const before = strokeOf(root)?.width ?? 1;
  const copy = structuredClone(root);
  const elements = [...elementsOf(copy)];
  for (const { attributes } of elements) {
    const own = numberOf(attributes['stroke-width']);
    if (own !== null) attributes['stroke-width'] = round((own * width) / before);
  }
  // Lines with no width of their own have 1.
  if (copy.attributes['stroke-width'] === undefined) copy.attributes['stroke-width'] = round(width / before);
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
