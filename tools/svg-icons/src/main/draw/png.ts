import { crc32, deflateSync } from 'node:zlib';

/** Pixels from left to right and top to bottom, 4 bytes each: red, green, blue and opacity. */
export interface Pixels {
  width: number;
  height: number;
  data: Buffer;
}

function chunk(type: string, data: Buffer): Buffer {
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const head = Buffer.alloc(4);
  const tail = Buffer.alloc(4);
  head.writeUInt32BE(data.length);
  tail.writeUInt32BE(crc32(body));
  return Buffer.concat([head, body, tail]);
}

/**
 * A PNG file. `opaque` leaves the channel of transparency out of it: the App Store refuses an icon that
 * has one, even with nothing transparent.
 */
export function encodePng({ width, height, data }: Pixels, { opaque = false } = {}): Buffer {
  if (data.length !== width * height * 4) throw new Error('A imagem não tem o tamanho esperado.');
  const channels = opaque ? 3 : 4;
  const stride = width * channels;
  const lines = Buffer.alloc((stride + 1) * height);
  let before = Buffer.alloc(stride);
  let line = Buffer.alloc(stride);
  const tried = [0, 1, 2, 3].map(() => Buffer.alloc(stride));
  for (let y = 0; y < height; y += 1) {
    if (opaque) for (let x = 0; x < width; x += 1) data.copy(line, x * 3, (y * width + x) * 4, (y * width + x) * 4 + 3);
    else data.copy(line, 0, y * stride, (y + 1) * stride);
    // The filter whose differences are the smallest is usually the one that compresses best.
    const sums = [0, 0, 0, 0];
    for (let i = 0; i < stride; i += 1) {
      const left = i >= channels ? line[i - channels]! : 0;
      const up = before[i]!;
      const values = [line[i]!, line[i]! - left, line[i]! - up, line[i]! - paeth(left, up, i >= channels ? before[i - channels]! : 0)];
      for (let filter = 0; filter < 4; filter += 1) {
        const value = values[filter]! & 255;
        tried[filter]![i] = value;
        sums[filter]! += value < 128 ? value : 256 - value;
      }
    }
    const best = sums.indexOf(Math.min(...sums));
    lines[y * (stride + 1)] = best === 3 ? 4 : best;
    tried[best]!.copy(lines, y * (stride + 1) + 1);
    [before, line] = [line, before];
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, opaque ? 2 : 6, 0, 0, 0], 8);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    // The colours are the ones of screens.
    chunk('sRGB', Buffer.from([0])),
    chunk('IDAT', deflateSync(lines, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

function paeth(left: number, up: number, corner: number): number {
  const guess = left + up - corner;
  const [a, b, c] = [Math.abs(guess - left), Math.abs(guess - up), Math.abs(guess - corner)];
  return a <= b && a <= c ? left : b <= c ? up : corner;
}
