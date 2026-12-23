import type { Point, Rect, Size } from '@tool/shared/edits';

/** `width / height`. null lets both sides free. */
export const RATIOS: { label: string; value: number | null | 'original' }[] = [
  { label: 'Livre', value: null },
  { label: 'Original', value: 'original' },
  { label: '1:1', value: 1 },
  { label: '4:3', value: 4 / 3 },
  { label: '3:2', value: 3 / 2 },
  { label: '16:9', value: 16 / 9 },
  { label: '3:4', value: 3 / 4 },
  { label: '9:16', value: 9 / 16 },
];

/** Changes an area to the proportion, holding the corner across from the one being dragged and never leaving the picture. */
export function withRatio(rect: Rect, dragged: Point, ratio: number | null, size: Size): Rect {
  if (!ratio) return rect;
  // From the middle of a side, that side decides.
  const wide = dragged.y === 0.5 || (dragged.x !== 0.5 && rect.width / ratio >= rect.height);
  const fixed = { x: rect.x + rect.width * (1 - dragged.x), y: rect.y + rect.height * (1 - dragged.y) };
  const room = (at: number, along: number, side: number) => (side === 0.5 ? Math.min(at, along - at) * 2 : side === 0 ? at : along - at);
  const width = Math.min(wide ? rect.width : rect.height * ratio, room(fixed.x, size.width, dragged.x), room(fixed.y, size.height, dragged.y) * ratio);
  const height = width / ratio;
  return { x: fixed.x - width * (1 - dragged.x), y: fixed.y - height * (1 - dragged.y), width, height };
}

/** The largest area with the proportion, in the middle of the picture. */
export function largestWith(ratio: number, { width, height }: Size): Rect {
  const wide = Math.min(width, height * ratio);
  const tall = wide / ratio;
  return { x: (width - wide) / 2, y: (height - tall) / 2, width: wide, height: tall };
}
