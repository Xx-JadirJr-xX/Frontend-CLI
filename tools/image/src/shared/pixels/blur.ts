import type { Pixels } from './index';

/** Columns done together, so the memory is read in order. */
const COLUMNS = 16;

/** Goes along a line of `length` groups of `lanes` values, and gives each one the average of those around it. */
type Pass = (line: Float32Array, out: Float32Array, length: number, lanes: number) => void;

/** Three averages in a row are close to a gaussian, and take the same time for any distance. */
function averages(sigma: number): Pass[] {
  const ideal = Math.sqrt((12 * sigma * sigma) / 3 + 1);
  let low = Math.floor(ideal);
  if (low % 2 === 0) low -= 1;
  const lows = Math.round((12 * sigma * sigma - 3 * low * low - 12 * low - 9) / (-4 * low - 4));
  return [0, 1, 2].map((index) => {
    const radius = ((index < lows ? low : low + 2) - 1) / 2;
    return (line, out, length, lanes) => {
      const total = radius * 2 + 1;
      for (let lane = 0; lane < lanes; lane++) {
        const at = (index: number) => line[Math.min(length - 1, Math.max(0, index)) * lanes + lane]!;
        let sum = 0;
        for (let i = -radius; i <= radius; i++) sum += at(i);
        for (let i = 0; i < length; i++) {
          out[i * lanes + lane] = sum / total;
          sum += at(i + radius + 1) - at(i - radius);
        }
      }
    };
  });
}

/** Exact, for short distances. */
function gaussian(sigma: number): Pass[] {
  const radius = Math.max(1, Math.ceil(sigma * 3));
  const weights = Array.from({ length: radius * 2 + 1 }, (_, index) => Math.exp(-((index - radius) ** 2) / (2 * sigma * sigma)));
  const sum = weights.reduce((total, weight) => total + weight, 0);
  const kernel = Float32Array.from(weights, (weight) => weight / sum);
  return [
    (line, out, length, lanes) => {
      for (let i = 0; i < length; i++) {
        for (let lane = 0; lane < lanes; lane++) {
          let value = 0;
          for (let k = -radius; k <= radius; k++) value += line[Math.min(length - 1, Math.max(0, i + k)) * lanes + lane]! * kernel[k + radius]!;
          out[i * lanes + lane] = value;
        }
      }
    },
  ];
}

/** Changes the picture it is given. `sigma` is in points. */
export function blur({ width, height, data }: Pixels, sigma: number): void {
  if (sigma < 0.1) return;
  const passes = sigma < 2 ? gaussian(sigma) : averages(sigma);
  const longest = Math.max(width, height);
  let line = new Float32Array(longest * COLUMNS * 4);
  let out = new Float32Array(longest * COLUMNS * 4);
  const run = (length: number, lanes: number) => {
    for (const pass of passes) {
      pass(line, out, length, lanes);
      [line, out] = [out, line];
    }
  };
  // Colours count by how much they are seen. The division comes back at the end of each direction.
  const load = (to: number, at: number) => {
    const alpha = data[at + 3]!;
    line[to] = data[at]! * alpha;
    line[to + 1] = data[at + 1]! * alpha;
    line[to + 2] = data[at + 2]! * alpha;
    line[to + 3] = alpha;
  };
  const store = (from: number, at: number) => {
    const alpha = line[from + 3]!;
    if (alpha > 0) {
      data[at] = line[from]! / alpha;
      data[at + 1] = line[from + 1]! / alpha;
      data[at + 2] = line[from + 2]! / alpha;
    }
    data[at + 3] = alpha;
  };
  for (let y = 0; y < height; y++) {
    const row = y * width * 4;
    for (let x = 0; x < width * 4; x += 4) load(x, row + x);
    run(width, 4);
    for (let x = 0; x < width * 4; x += 4) store(x, row + x);
  }
  for (let first = 0; first < width; first += COLUMNS) {
    const count = Math.min(COLUMNS, width - first);
    for (let y = 0; y < height; y++) for (let x = 0; x < count; x++) load((y * count + x) * 4, (y * width + first + x) * 4);
    run(height, count * 4);
    for (let y = 0; y < height; y++) for (let x = 0; x < count; x++) store((y * count + x) * 4, (y * width + first + x) * 4);
  }
}
