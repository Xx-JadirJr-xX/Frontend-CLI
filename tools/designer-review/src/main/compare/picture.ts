import pixelmatch from 'pixelmatch';
import type { Rect } from '@tool/shared/model';

/** Four bytes for each pixel, in the same order on both sides. */
export interface Bitmap {
  width: number;
  height: number;
  data: Uint8Array;
}

/** Small enough to ignore how each program smooths letters, big enough to see a colour that changed. */
const THRESHOLD = 0.08;
/** Side of the squares in which changed pixels are gathered. */
const CELL = 8;
/** How far from the colours around it a pixel still counts as the same letter. */
const LETTER_SLACK = 32;
/** How much the ink of a short stretch, across or down, may change when letters only drift: half a black pixel. */
const INK_SLACK = 128;

/** The same picture on a bigger sheet. What is beyond it gets a colour no page has, so it counts as different. */
function onSheet({ width, height, data }: Bitmap, sheet: { width: number; height: number }): Uint8Array {
  if (width === sheet.width && height === sheet.height) return data;
  const out = new Uint8Array(sheet.width * sheet.height * 4);
  new Uint32Array(out.buffer).fill(0xffff00ff);
  const row = Math.min(width, sheet.width) * 4;
  for (let y = 0; y < Math.min(height, sheet.height); y += 1) out.set(data.subarray(y * width * 4, y * width * 4 + row), y * sheet.width * 4);
  return out;
}

function maskOf(areas: Rect[], { width, height }: { width: number; height: number }): Uint8Array {
  const mask = new Uint8Array(width * height);
  for (const area of areas) {
    const [left, end] = [Math.max(0, Math.floor(area.x)), Math.min(width, Math.ceil(area.x + area.width))];
    for (let y = Math.max(0, Math.floor(area.y)); y < Math.min(height, Math.ceil(area.y + area.height)); y += 1) if (end > left) mask.fill(1, y * width + left, y * width + end);
  }
  return mask;
}

export interface PictureDifference {
  /** The changed pixels in red over a faded copy. */
  image: Bitmap;
  /** From 0 to 1. */
  share: number;
  /** Where the changes are, the biggest first. Only where there is something on both sides. */
  regions: { rect: Rect; share: number }[];
}

/** In `letters`, what moved by less than a pixel does not count. */
export function comparePictures(reference: Bitmap, target: Bitmap, ignored: Rect[] = [], letters: Rect[] = []): PictureDifference {
  const sheet = { width: Math.max(reference.width, target.width), height: Math.max(reference.height, target.height) };
  const output = new Uint8Array(sheet.width * sheet.height * 4);
  const [a, b] = [onSheet(reference, sheet), onSheet(target, sheet)];
  const options = { threshold: THRESHOLD, ignoreMask: maskOf(ignored, sheet), checkerboard: false };
  let count = pixelmatch(a, b, output, sheet.width, sheet.height, { ...options, alpha: 0.15, diffColor: [255, 40, 40], aaColor: [255, 255, 255] });
  if (!count) return { image: { ...sheet, data: output }, share: 0, regions: [] };
  const mask = new Uint8Array(output.length);
  pixelmatch(a, b, mask, sheet.width, sheet.height, { ...options, diffMask: true });
  for (const at of driftIn(mask, a, b, sheet, letters)) {
    mask[at * 4 + 3] = 0;
    // As it does with the smoothing of the letters.
    output.set([255, 255, 255, 255], at * 4);
    count -= 1;
  }
  return { image: { ...sheet, data: output }, share: count / (sheet.width * sheet.height), regions: regionsOf(mask, sheet, { width: Math.min(reference.width, target.width), height: Math.min(reference.height, target.height) }) };
}

/**
 * Google serves more than one build of the same font, and each side may get another one. The letters then
 * differ by a fraction of a pixel: the colours are the ones that were already side by side, and
 * there is as much ink as before. A line over the letters brings more. Returns the pixels that are only that.
 */
function driftIn(mask: Uint8Array, a: Uint8Array, b: Uint8Array, { width, height }: { width: number; height: number }, letters: Rect[]): Set<number> {
  const found = new Set<number>();
  const isAround = (from: Uint8Array, to: Uint8Array, x: number, y: number) => {
    for (let channel = 0; channel < 3; channel += 1) {
      let [low, high] = [255, 0];
      for (let row = Math.max(0, y - 1); row <= Math.min(height - 1, y + 1); row += 1) {
        for (let column = Math.max(0, x - 1); column <= Math.min(width - 1, x + 1); column += 1) {
          const value = to[(row * width + column) * 4 + channel]!;
          low = Math.min(low, value);
          high = Math.max(high, value);
        }
      }
      const value = from[(y * width + x) * 4 + channel]!;
      // On bare paper there is no letter to have drifted.
      const slack = Math.min(LETTER_SLACK, (high - low) / 2);
      if (value < low - slack || value > high + slack) return false;
    }
    return true;
  };
  const keepsInk = (x: number, y: number, right: number, down: number) => {
    let more = 0;
    for (let step = -3; step <= 3; step += 1) {
      const [column, row] = [x + step * right, y + step * down];
      if (column < 0 || column >= width || row < 0 || row >= height) continue;
      const at = (row * width + column) * 4;
      more += (a[at]! + a[at + 1]! + a[at + 2]! - b[at]! - b[at + 1]! - b[at + 2]!) / 3;
    }
    return Math.abs(more) <= INK_SLACK;
  };
  for (const area of letters) {
    // Letters go a little beyond their box.
    const [left, right] = [Math.max(0, Math.floor(area.x) - 2), Math.min(width, Math.ceil(area.x + area.width) + 2)];
    for (let y = Math.max(0, Math.floor(area.y) - 2); y < Math.min(height, Math.ceil(area.y + area.height) + 2); y += 1) {
      for (let x = left; x < right; x += 1) {
        const at = y * width + x;
        if (mask[at * 4 + 3] && (keepsInk(x, y, 1, 0) || keepsInk(x, y, 0, 1)) && isAround(a, b, x, y) && isAround(b, a, x, y)) found.add(at);
      }
    }
  }
  return found;
}

/** Gathers changed pixels that are close to each other. */
function regionsOf(mask: Uint8Array, sheet: { width: number; height: number }, { width, height }: { width: number; height: number }): PictureDifference['regions'] {
  const columns = Math.ceil(width / CELL);
  const rows = Math.ceil(height / CELL);
  const counts = new Uint16Array(columns * rows);
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) if (mask[(y * sheet.width + x) * 4 + 3]) counts[Math.floor(y / CELL) * columns + Math.floor(x / CELL)]! += 1;
  const seen = new Uint8Array(counts.length);
  const regions: PictureDifference['regions'] = [];
  for (let first = 0; first < counts.length; first += 1) {
    if (!counts[first] || seen[first]) continue;
    seen[first] = 1;
    let [left, top, right, bottom, pixels] = [columns, rows, 0, 0, 0];
    const queue = [first];
    for (let cell = queue.pop(); cell !== undefined; cell = queue.pop()) {
      const [column, row] = [cell % columns, Math.floor(cell / columns)];
      left = Math.min(left, column);
      right = Math.max(right, column);
      top = Math.min(top, row);
      bottom = Math.max(bottom, row);
      pixels += counts[cell]!;
      // Two squares away still counts as the same change: letters of a word have gaps between them.
      for (let y = Math.max(0, row - 2); y <= Math.min(rows - 1, row + 2); y += 1) {
        for (let x = Math.max(0, column - 2); x <= Math.min(columns - 1, column + 2); x += 1) {
          const next = y * columns + x;
          if (counts[next] && !seen[next]) {
            seen[next] = 1;
            queue.push(next);
          }
        }
      }
    }
    const rect = { x: left * CELL, y: top * CELL, width: Math.min(width, (right + 1) * CELL) - left * CELL, height: Math.min(height, (bottom + 1) * CELL) - top * CELL };
    // A few loose pixels are how a line was rounded.
    if (pixels >= 12) regions.push({ rect, share: pixels / (rect.width * rect.height) });
  }
  return regions.sort((a, b) => b.rect.width * b.rect.height * b.share - a.rect.width * a.rect.height * a.share);
}

/** A piece of a picture. */
export function crop({ width, height, data }: Bitmap, rect: Rect): Bitmap {
  const [x, y] = [Math.max(0, Math.min(width - 1, Math.round(rect.x))), Math.max(0, Math.min(height - 1, Math.round(rect.y)))];
  const size = { width: Math.max(1, Math.min(width - x, Math.round(rect.width))), height: Math.max(1, Math.min(height - y, Math.round(rect.height))) };
  const out = new Uint8Array(size.width * size.height * 4);
  for (let row = 0; row < size.height; row += 1) out.set(data.subarray(((y + row) * width + x) * 4, ((y + row) * width + x + size.width) * 4), row * size.width * 4);
  return { ...size, data: out };
}

export const meets = (a: Rect, b: Rect, margin = 0) => a.x < b.x + b.width + margin && b.x < a.x + a.width + margin && a.y < b.y + b.height + margin && b.y < a.y + a.height + margin;
