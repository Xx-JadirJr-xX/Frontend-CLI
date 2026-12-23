import { blank, type Pixels } from './index';

/** Lanczos: sharp, and with no pattern of its own when the picture is reduced. */
const LOBES = 3;

function lanczos(x: number): number {
  if (x === 0) return 1;
  if (Math.abs(x) >= LOBES) return 0;
  const angle = Math.PI * x;
  return (LOBES * Math.sin(angle) * Math.sin(angle / LOBES)) / (angle * angle);
}

interface Weights {
  /** The first point each new one is made from, and how many. */
  starts: Int32Array;
  counts: Int32Array;
  values: Float32Array;
  most: number;
}

/** How much each of the old points counts in each of the new ones, along one side. */
function weightsFor(from: number, to: number): Weights {
  const scale = from / to;
  const spread = Math.max(1, scale);
  const reach = LOBES * spread;
  const most = Math.ceil(reach * 2) + 2;
  const starts = new Int32Array(to);
  const counts = new Int32Array(to);
  const values = new Float32Array(to * most);
  for (let i = 0; i < to; i++) {
    const center = (i + 0.5) * scale - 0.5;
    const first = Math.max(0, Math.ceil(center - reach));
    const last = Math.min(from - 1, Math.floor(center + reach));
    let sum = 0;
    for (let j = first; j <= last; j++) sum += values[i * most + j - first] = lanczos((j - center) / spread);
    for (let j = first; j <= last; j++) values[i * most + j - first]! /= sum;
    starts[i] = first;
    counts[i] = last - first + 1;
  }
  return { starts, counts, values, most };
}

/** Draws the picture in another size. */
export function resize(source: Pixels, width: number, height: number): Pixels {
  if (source.width === width && source.height === height) return source;
  const { data } = source;
  const across = weightsFor(source.width, width);
  const down = weightsFor(source.height, height);
  const out = blank(width, height);

  // Only the lines that the current one is made from are kept, whatever the size of the picture.
  const kept = Array.from({ length: down.most }, () => new Float32Array(width * 4));
  const keeps = new Int32Array(down.most).fill(-1);
  const lineOf = (y: number): Float32Array => {
    const slot = y % down.most;
    const line = kept[slot]!;
    if (keeps[slot] === y) return line;
    keeps[slot] = y;
    const row = y * source.width * 4;
    for (let x = 0; x < width; x++) {
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      const count = across.counts[x]!;
      let at = row + across.starts[x]! * 4;
      let weight = x * across.most;
      for (let i = 0; i < count; i++, at += 4) {
        // By how much of it is seen, or the colour hidden under what is transparent would come up.
        const share = across.values[weight++]! * data[at + 3]!;
        r += data[at]! * share;
        g += data[at + 1]! * share;
        b += data[at + 2]! * share;
        a += share;
      }
      const to = x * 4;
      line[to] = r;
      line[to + 1] = g;
      line[to + 2] = b;
      line[to + 3] = a;
    }
    return line;
  };

  const sum = new Float32Array(width * 4);
  for (let y = 0; y < height; y++) {
    sum.fill(0);
    for (let i = 0; i < down.counts[y]!; i++) {
      const line = lineOf(down.starts[y]! + i);
      const weight = down.values[y * down.most + i]!;
      for (let at = 0; at < sum.length; at++) sum[at]! += line[at]! * weight;
    }
    let to = y * width * 4;
    for (let at = 0; at < sum.length; at += 4, to += 4) {
      const alpha = sum[at + 3]!;
      if (alpha <= 0) continue;
      out.data[to] = sum[at]! / alpha;
      out.data[to + 1] = sum[at + 1]! / alpha;
      out.data[to + 2] = sum[at + 2]! / alpha;
      out.data[to + 3] = alpha;
    }
  }
  return out;
}
