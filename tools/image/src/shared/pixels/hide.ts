import type { Mark, Rect, Size } from '../edits';
import { parseColor, type Pixels } from './index';

type Hide = Extract<Mark, { type: 'hide' }>;

/** All that is left of the longest side of an area that was blurred: too little to guess what was written. */
const CELLS = 8;
/** Each average takes in at least this many points on each side, or a small area would stay as it was. */
const SMALLEST_CELL = 6;

/** Every point that the area touches, even by a corner. */
function touched({ x, y, width, height }: Rect, scale: number, size: Size): Rect | null {
  const left = Math.max(0, Math.floor(x * scale));
  const top = Math.max(0, Math.floor(y * scale));
  const right = Math.min(size.width, Math.ceil((x + width) * scale));
  const bottom = Math.min(size.height, Math.ceil((y + height) * scale));
  return right > left && bottom > top ? { x: left, y: top, width: right - left, height: bottom - top } : null;
}

function cover({ data, width }: Pixels, area: Rect, color: string): void {
  const [r, g, b] = parseColor(color);
  for (let y = area.y; y < area.y + area.height; y++) {
    for (let x = area.x; x < area.x + area.width; x++) {
      const at = (y * width + x) * 4;
      data[at] = r;
      data[at + 1] = g;
      data[at + 2] = b;
      data[at + 3] = 255;
    }
  }
}

/**
 * A blur can be undone when what was under it is a text in a known letter. Here the area becomes a few
 * averages, and only they are blurred, so there is nothing to bring back.
 */
function smear({ data, width }: Pixels, area: Rect): void {
  const cell = Math.max(SMALLEST_CELL, Math.max(area.width, area.height) / CELLS);
  const columns = Math.max(1, Math.floor(area.width / cell));
  const rows = Math.max(1, Math.floor(area.height / cell));
  const sums = new Float64Array(columns * rows * 5);
  for (let y = 0; y < area.height; y++) {
    const row = Math.floor((y * rows) / area.height) * columns;
    for (let x = 0; x < area.width; x++) {
      const at = ((area.y + y) * width + area.x + x) * 4;
      const to = (row + Math.floor((x * columns) / area.width)) * 5;
      const alpha = data[at + 3]!;
      sums[to]! += data[at]! * alpha;
      sums[to + 1]! += data[at + 1]! * alpha;
      sums[to + 2]! += data[at + 2]! * alpha;
      sums[to + 3]! += alpha;
      sums[to + 4]! += 1;
    }
  }
  // Red, green and blue by how much they are seen, and how much that is.
  const cells = new Float64Array(columns * rows * 4);
  for (let index = 0; index < columns * rows; index++) for (let i = 0; i < 4; i++) cells[index * 4 + i] = sums[index * 5 + i]! / sums[index * 5 + 4]!;
  const values = [0, 0, 0, 0];
  for (let y = 0; y < area.height; y++) {
    const v = Math.min(rows - 1, Math.max(0, ((y + 0.5) * rows) / area.height - 0.5));
    const top = Math.floor(v);
    const bottom = Math.min(rows - 1, top + 1);
    for (let x = 0; x < area.width; x++) {
      const u = Math.min(columns - 1, Math.max(0, ((x + 0.5) * columns) / area.width - 0.5));
      const left = Math.floor(u);
      const right = Math.min(columns - 1, left + 1);
      for (let i = 0; i < 4; i++) {
        const above = cells[(top * columns + left) * 4 + i]! * (1 - u + left) + cells[(top * columns + right) * 4 + i]! * (u - left);
        const below = cells[(bottom * columns + left) * 4 + i]! * (1 - u + left) + cells[(bottom * columns + right) * 4 + i]! * (u - left);
        values[i] = above * (1 - v + top) + below * (v - top);
      }
      const at = ((area.y + y) * width + area.x + x) * 4;
      const alpha = values[3]!;
      // The colour of a transparent point is still in the file, so it goes too.
      for (let i = 0; i < 3; i++) data[at + i] = alpha > 0 ? values[i]! / alpha : 0;
      data[at + 3] = alpha;
    }
  }
}

/** Destroys what is in the areas. Comes before the adjustments, which would spread it around. */
export function hide(picture: Pixels, marks: Mark[], scale = 1): void {
  for (const mark of marks) {
    const area = mark.type === 'hide' ? touched(mark.rect, scale, picture) : null;
    if (!area) continue;
    if ((mark as Hide).mode === 'cover') cover(picture, area, mark.color);
    else smear(picture, area);
  }
}

/** Again after the adjustments, so the cover has the colour that was chosen. */
export function coverAgain(picture: Pixels, marks: Mark[], scale = 1): void {
  for (const mark of marks) {
    const area = mark.type === 'hide' && mark.mode === 'cover' ? touched(mark.rect, scale, picture) : null;
    if (area) cover(picture, area, mark.color);
  }
}
