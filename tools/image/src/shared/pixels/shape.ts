import { clampRect, insideTurned, type Rect, type Shape } from '../edits';
import { blank, parseColor, words, type Pixels } from './index';
import { resize } from './resize';

function crop(source: Pixels, rect: Rect): Pixels {
  const out = blank(rect.width, rect.height);
  const from = words(source);
  const to = words(out);
  for (let y = 0; y < rect.height; y++) {
    const start = (rect.y + y) * source.width + rect.x;
    to.set(from.subarray(start, start + rect.width), y * rect.width);
  }
  return out;
}

/** Puts each pixel in another place. `place` says where the first one goes, and the steps for the next in the line and for the next line. */
function rearrange(source: Pixels, width: number, height: number, first: number, step: number, line: number): Pixels {
  const out = blank(width, height);
  const from = words(source);
  const to = words(out);
  for (let y = 0, at = 0; y < source.height; y++) {
    let target = first + y * line;
    for (let x = 0; x < source.width; x++, target += step) to[target] = from[at++]!;
  }
  return out;
}

function turn(source: Pixels, quarters: 1 | 2 | 3): Pixels {
  const { width, height } = source;
  if (quarters === 1) return rearrange(source, height, width, height - 1, height, -1);
  if (quarters === 2) return rearrange(source, width, height, width * height - 1, -1, -width);
  return rearrange(source, height, width, (width - 1) * height, -height, 1);
}

/** The curve of Catmull-Rom: the weights of the four points around a place between two of them. */
function around(t: number, weights: Float64Array): void {
  const t2 = t * t;
  const t3 = t2 * t;
  weights[0] = (-t3 + 2 * t2 - t) / 2;
  weights[1] = (3 * t3 - 5 * t2 + 2) / 2;
  weights[2] = (-3 * t3 + 4 * t2 + t) / 2;
  weights[3] = (t3 - t2) / 2;
}

function straighten(source: Pixels, angle: number): Pixels {
  const { width, height, data } = source;
  const size = insideTurned(source, angle);
  const out = blank(size.width, size.height);
  const cos = Math.cos((angle * Math.PI) / 180);
  const sin = Math.sin((angle * Math.PI) / 180);
  const wx = new Float64Array(4);
  const wy = new Float64Array(4);
  let to = 0;
  for (let y = 0; y < size.height; y++) {
    const dy = y + 0.5 - size.height / 2;
    for (let x = 0; x < size.width; x++, to += 4) {
      const dx = x + 0.5 - size.width / 2;
      // The way back: from the new place to the old one.
      const sx = dx * cos + dy * sin + width / 2 - 0.5;
      const sy = -dx * sin + dy * cos + height / 2 - 0.5;
      const x0 = Math.floor(sx);
      const y0 = Math.floor(sy);
      around(sx - x0, wx);
      around(sy - y0, wy);
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      for (let j = 0; j < 4; j++) {
        const row = Math.min(height - 1, Math.max(0, y0 - 1 + j)) * width;
        for (let i = 0; i < 4; i++) {
          const at = (row + Math.min(width - 1, Math.max(0, x0 - 1 + i))) * 4;
          const share = wx[i]! * wy[j]! * data[at + 3]!;
          r += data[at]! * share;
          g += data[at + 1]! * share;
          b += data[at + 2]! * share;
          a += share;
        }
      }
      if (a <= 0) continue;
      out.data[to] = r / a;
      out.data[to + 1] = g / a;
      out.data[to + 2] = b / a;
      out.data[to + 3] = a;
    }
  }
  return out;
}

function changeCanvas(source: Pixels, width: number, height: number, x: number, y: number, color: string | null): Pixels {
  const out = blank(width, height);
  if (color) {
    const [r, g, b] = parseColor(color);
    for (let at = 0; at < out.data.length; at += 4) {
      out.data[at] = r;
      out.data[at + 1] = g;
      out.data[at + 2] = b;
      out.data[at + 3] = 255;
    }
  }
  const from = words(source);
  const to = words(out);
  const left = Math.max(0, -x);
  const right = Math.min(source.width, width - x);
  if (right <= left) return out;
  for (let row = Math.max(0, -y); row < Math.min(source.height, height - y); row++) {
    to.set(from.subarray(row * source.width + left, row * source.width + right), (row + y) * width + left + x);
  }
  return out;
}

/** `scale` is the size of `source` compared with the real picture, when it is a smaller copy of it. */
export function applyShape(source: Pixels, shape: Shape, scale = 1): Pixels {
  const scaled = (value: number) => Math.max(1, Math.round(value * scale));
  switch (shape.type) {
    case 'crop': {
      const { x, y, width, height } = shape.rect;
      return crop(source, clampRect({ x: x * scale, y: y * scale, width: width * scale, height: height * scale }, source));
    }
    case 'turn':
      return turn(source, shape.quarters);
    case 'flip': {
      const { width, height } = source;
      return shape.axis === 'horizontal' ? rearrange(source, width, height, width - 1, -1, width) : rearrange(source, width, height, (height - 1) * width, 1, -width);
    }
    case 'straighten':
      return shape.angle ? straighten(source, shape.angle) : source;
    case 'resize':
      return resize(source, scaled(shape.width), scaled(shape.height));
    case 'canvas':
      return changeCanvas(source, scaled(shape.width), scaled(shape.height), Math.round(shape.x * scale), Math.round(shape.y * scale), shape.color);
  }
}
