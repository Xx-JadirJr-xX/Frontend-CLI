import type { Rect } from '@tool/shared/model';
import type { Bitmap } from './picture';

/**
 * What a picture tells by itself: where the letters are, their colour and how thick they are, and the
 * boxes with a colour or a border. A program of Windows says what is written and where, and little more.
 */

/** A pixel as one number. The fourth byte says nothing in a picture of a screen. */
const at = ({ width, data }: Bitmap, x: number, y: number) => {
  const place = (y * width + x) * 4;
  return (data[place]! << 16) | (data[place + 1]! << 8) | data[place + 2]!;
};
const far = (a: number, b: number) => Math.max(Math.abs((a >> 16) - (b >> 16)), Math.abs(((a >> 8) & 255) - ((b >> 8) & 255)), Math.abs((a & 255) - (b & 255)));
export const hexOf = (color: number) => `#${color.toString(16).padStart(6, '0').toUpperCase()}`;

/** The whole pixels of a rectangle that are in the picture. */
function inside({ width, height }: Bitmap, rect: Rect) {
  const [left, top] = [Math.max(0, Math.round(rect.x)), Math.max(0, Math.round(rect.y))];
  return { left, top, right: Math.min(width, Math.round(rect.x + rect.width)), bottom: Math.min(height, Math.round(rect.y + rect.height)) };
}

/** The colour that takes most of an area. null when it is out of the picture. */
export function mainColor(bitmap: Bitmap, rect: Rect): number | null {
  const { left, top, right, bottom } = inside(bitmap, rect);
  const counts = new Map<number, number>();
  for (let y = top; y < bottom; y += 1) for (let x = left; x < right; x += 1) counts.set(at(bitmap, x, y), (counts.get(at(bitmap, x, y)) ?? 0) + 1);
  let [best, most]: [number | null, number] = [null, 0];
  for (const [color, count] of counts) if (count > most) [best, most] = [color, count];
  return best;
}

export interface Ink {
  /** Around what is drawn, and nothing more. */
  rect: Rect;
  color: string;
  background: string;
  /** How much is painted, in whole pixels. With the same words at the same size, it says how bold they are. */
  amount: number;
  lines: number;
}

/** Fewer steps than this away from what is behind is nothing that was drawn. */
const FAINT = 24;

/** What is drawn over the background of an area, such as the words of a text. */
export function inkOf(bitmap: Bitmap, area: Rect): Ink | null {
  const { left, top, right, bottom } = inside(bitmap, area);
  const behind = mainColor(bitmap, area);
  if (behind === null) return null;
  let strongest = 0;
  for (let y = top; y < bottom; y += 1) for (let x = left; x < right; x += 1) strongest = Math.max(strongest, far(at(bitmap, x, y), behind));
  if (strongest < FAINT) return null;
  // The soft edge of a letter is wider in some programs than in others.
  const least = Math.max(FAINT / 2, strongest * 0.35);
  let [x0, y0, x1, y1, amount] = [right, bottom, left, top, 0];
  /** How many pixels there are of each amount of blue, green and red. */
  const reached = [new Uint32Array(256), new Uint32Array(256), new Uint32Array(256)];
  const rows: boolean[] = [];
  for (let y = top; y < bottom; y += 1) {
    let isWritten = false;
    for (let x = left; x < right; x += 1) {
      const color = at(bitmap, x, y);
      const contrast = far(color, behind);
      amount += contrast / strongest;
      if (contrast < least) continue;
      isWritten = true;
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x + 1);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y + 1);
      for (const shift of [16, 8, 0]) reached[shift / 8]![(color >> shift) & 255]! += 1;
    }
    rows.push(isWritten);
  }
  // Two rows with nothing separate one line of words from the next. An accent is closer than that.
  let [lines, empty] = [0, 2];
  for (const isWritten of rows) {
    if (isWritten && empty >= 2) lines += 1;
    empty = isWritten ? 0 : empty + 1;
  }
  // Windows smooths letters in each colour apart, so few pixels have the real one. Each colour by itself gets
  // there, and a few pixels are left out for being odd.
  const farthest = (shift: number) => {
    const from = (behind >> shift) & 255;
    const counts = reached[shift / 8]!;
    const total = counts.reduce((sum, count) => sum + count, 0);
    const end = (step: 1 | -1) => {
      let seen = 0;
      for (let value = step === 1 ? 0 : 255; value >= 0 && value < 256; value += step) if ((seen += counts[value]!) > total * 0.03) return value;
      return from;
    };
    const [low, high] = [end(1), end(-1)];
    return from - low > high - from ? low : high;
  };
  const color = (farthest(16) << 16) | (farthest(8) << 8) | farthest(0);
  return { rect: { x: x0, y: y0, width: x1 - x0, height: y1 - y0 }, color: hexOf(color), background: hexOf(behind), amount, lines };
}

export interface Drawn {
  rect: Rect;
  background: string;
  /** Top, right, bottom and left, in the notation of `Box`. */
  borders: string[];
  radius: number;
}

const LEAST_SIDE = 12;
/** A line thicker than this is a box of its own. */
const THICKEST = 3;

/**
 * The boxes that can be seen: areas of one colour with four straight sides. Whatever is written or
 * drawn inside only makes holes in them.
 */
export function boxesOf(bitmap: Bitmap): { boxes: Drawn[]; background: string } {
  const { width, height } = bitmap;
  const pixels = new Int32Array(width * height);
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) pixels[y * width + x] = at(bitmap, x, y);
  const areas = new Int32Array(width * height).fill(-1);
  const found: { left: number; top: number; right: number; bottom: number; count: number; color: number }[] = [];
  const queue = new Int32Array(width * height);
  for (let first = 0; first < pixels.length; first += 1) {
    if (areas[first] !== -1) continue;
    const color = pixels[first]!;
    const area = { left: width, top: height, right: 0, bottom: 0, count: 0, color };
    const id = found.length;
    let [from, to] = [0, 0];
    queue[to++] = first;
    areas[first] = id;
    while (from < to) {
      const here = queue[from++]!;
      const x = here % width;
      const y = (here - x) / width;
      area.count += 1;
      if (x < area.left) area.left = x;
      if (x >= area.right) area.right = x + 1;
      if (y < area.top) area.top = y;
      if (y >= area.bottom) area.bottom = y + 1;
      if (x > 0 && areas[here - 1] === -1 && pixels[here - 1] === color) (areas[here - 1] = id), (queue[to++] = here - 1);
      if (x < width - 1 && areas[here + 1] === -1 && pixels[here + 1] === color) (areas[here + 1] = id), (queue[to++] = here + 1);
      if (y > 0 && areas[here - width] === -1 && pixels[here - width] === color) (areas[here - width] = id), (queue[to++] = here - width);
      if (y < height - 1 && areas[here + width] === -1 && pixels[here + width] === color) (areas[here + width] = id), (queue[to++] = here + width);
    }
    found.push(area);
  }
  // What goes around the edge is what everything else is on, even if a box in the middle is bigger.
  const edges = new Map<number, number>();
  const touch = (x: number, y: number) => edges.set(areas[y * width + x]!, (edges.get(areas[y * width + x]!) ?? 0) + 1);
  for (let x = 0; x < width; x += 1) (touch(x, 0), touch(x, height - 1));
  for (let y = 0; y < height; y += 1) (touch(0, y), touch(width - 1, y));
  const page = found[[...edges].reduce((best, edge) => (edge[1] > best[1] ? edge : best))[0]]!;

  const boxes: Drawn[] = [];
  found.forEach((area, id) => {
    const { left, top, right, bottom, count, color } = area;
    const [wide, tall] = [right - left, bottom - top];
    if (wide < LEAST_SIDE || tall < LEAST_SIDE || area === page) return;
    // Where the straight part of each side begins, past the biggest corner.
    const corner = Math.min(16, Math.floor(Math.min(wide, tall) / 2) - 1);
    const mine = (x: number, y: number) => areas[y * width + x] === id;
    const share = (length: number, is: (step: number) => boolean) => {
      let hits = 0;
      for (let step = corner; step < length - corner; step += 1) if (is(step)) hits += 1;
      return length - 2 * corner > 0 ? hits / (length - 2 * corner) : 0;
    };
    const isStraight = [
      share(wide, (step) => mine(left + step, top)),
      share(tall, (step) => mine(right - 1, top + step)),
      share(wide, (step) => mine(left + step, bottom - 1)),
      share(tall, (step) => mine(left, top + step)),
    ].every((part) => part > 0.85);
    if (!isStraight) return;
    // Only the outline of something: what is inside it tells about it.
    if (count < 2 * THICKEST * (wide + tall) && count < wide * tall * 0.25) return;

    /** The line right outside of a side, going away from the box. */
    const lineOf = (length: number, pixel: (step: number, away: number) => number | null): { size: number; color: number } | null => {
      const usual = (away: number): number | null => {
        const counts = new Map<number, number>();
        let seen = 0;
        for (let step = corner; step < length - corner; step += 1) {
          const value = pixel(step, away);
          if (value === null) return null;
          seen += 1;
          counts.set(value, (counts.get(value) ?? 0) + 1);
        }
        for (const [value, times] of counts) if (times > seen * 0.85) return value;
        return null;
      };
      const line = usual(1);
      // A shade that nobody sees is not a border.
      if (line === null || far(line, color) < FAINT / 2) return null;
      let size = 1;
      while (size <= THICKEST && usual(size + 1) === line) size += 1;
      return size <= THICKEST ? { size, color: line } : null;
    };
    const pixel = (x: number, y: number) => (x < 0 || y < 0 || x >= width || y >= height ? null : pixels[y * width + x]!);
    const lines = [
      lineOf(wide, (step, away) => pixel(left + step, top - away)),
      lineOf(tall, (step, away) => pixel(right - 1 + away, top + step)),
      lineOf(wide, (step, away) => pixel(left + step, bottom - 1 + away)),
      lineOf(tall, (step, away) => pixel(left - away, top + step)),
    ];
    const [above, after, below, before] = lines.map((line) => line?.size ?? 0) as [number, number, number, number];
    // How much is missing from the corners tells how round they are. The soft pixels of the curve count in part.
    let missing = 0;
    for (const [x, y, along, down] of [[left, top, 1, 1], [right - 1, top, -1, 1], [right - 1, bottom - 1, -1, -1], [left, bottom - 1, 1, -1]] as const) {
      const beside = lines[down === 1 ? 0 : 2]?.color ?? pixel(x - along, y - down);
      const whole = beside === null ? 0 : far(beside, color);
      for (let row = 0; row < corner && whole; row += 1) for (let step = 0; step < corner && !mine(x + step * along, y + row * down); step += 1) missing += Math.min(1, far(pixels[(y + row * down) * width + x + step * along]!, color) / whole);
    }
    const inner = Math.sqrt(missing / 4 / (1 - Math.PI / 4));
    const radius = inner < 1.5 ? 0 : Math.round(inner + Math.min(above, before));
    boxes.push({ rect: { x: left - before, y: top - above, width: wide + before + after, height: tall + above + below }, background: hexOf(color), borders: lines.map((line) => (line ? `${line.size}px ${hexOf(line.color)}` : '0')), radius: Math.min(radius, Math.floor(Math.min(wide, tall) / 2)) });
  });
  return { boxes, background: hexOf(page.color) };
}
