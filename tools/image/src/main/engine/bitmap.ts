// Reads BMP and ICO, which the library that reads the other formats does not.
import { ImageError } from './errors';

export interface Bitmap {
  width: number;
  height: number;
  /** RGBA. */
  data: Buffer;
}

const damaged = () => new ImageError('O arquivo está corrompido ou incompleto.');

const FILE_HEADER = 14;
const RLE8 = 1;
const RLE4 = 2;
const BITFIELDS = 3;
const ALPHA_BITFIELDS = 6;

/** Takes the bits of one channel out of a pixel and spreads them over 0 to 255. */
function channel(mask: number): (pixel: number) => number {
  if (!mask) return () => 0;
  const shift = 31 - Math.clz32(mask & -mask);
  const max = mask >>> shift;
  return (pixel) => Math.round((((pixel & mask) >>> shift) * 255) / max);
}

/** Lines compressed by repetition. Gives one byte for each pixel. */
function unpackRle(data: Buffer, start: number, width: number, height: number, bits: number): Buffer {
  const out = Buffer.alloc(width * height);
  let at = start;
  let x = 0;
  let y = 0;
  const put = (value: number) => {
    if (x < width && y < height) out[y * width + x] = value;
    x += 1;
  };
  while (at + 1 < data.length) {
    const count = data[at]!;
    const value = data[at + 1]!;
    at += 2;
    if (count) {
      for (let i = 0; i < count; i++) put(bits === 8 ? value : i % 2 ? value & 15 : value >> 4);
    } else if (value === 0) {
      x = 0;
      y += 1;
    } else if (value === 1) return out;
    else if (value === 2) {
      if (at + 1 >= data.length) break;
      x += data[at]!;
      y += data[at + 1]!;
      at += 2;
    } else {
      const bytes = bits === 8 ? value : Math.ceil(value / 2);
      if (at + bytes > data.length) throw damaged();
      for (let i = 0; i < value; i++) put(bits === 8 ? data[at + i]! : i % 2 ? data[at + (i >> 1)]! & 15 : data[at + (i >> 1)]! >> 4);
      // Each run takes an even number of bytes.
      at += bytes + (bytes % 2);
    }
  }
  // The end was never marked, so part of the picture is missing.
  throw damaged();
}

/** `dib` begins at the header after the one of the file. `pixels` is where the picture is, or null for right after the palette. In an icon a second picture, the mask, says what is transparent. */
function readDib(dib: Buffer, pixels: number | null, icon: boolean, maxPixels: number): Bitmap {
  if (dib.length < 16) throw damaged();
  const header = dib.readUInt32LE(0);
  const old = header === 12;
  if ((!old && header < 40) || dib.length < header) throw damaged();
  const width = old ? dib.readUInt16LE(4) : dib.readInt32LE(4);
  const signed = old ? dib.readUInt16LE(6) : dib.readInt32LE(8);
  const topDown = signed < 0;
  const height = icon ? Math.floor(Math.abs(signed) / 2) : Math.abs(signed);
  const bits = dib.readUInt16LE(old ? 10 : 14);
  const compression = old ? 0 : dib.readUInt32LE(16);
  if (width <= 0 || height <= 0) throw damaged();
  if (width * height > maxPixels) throw new ImageError('A imagem tem pixels demais para ser aberta com segurança.');
  if (![1, 4, 8, 16, 24, 32].includes(bits)) throw damaged();
  if (![0, RLE8, RLE4, BITFIELDS, ALPHA_BITFIELDS].includes(compression)) throw new ImageError('Este tipo de BMP não é aceito.');

  let masks = bits === 16 ? [0x7c00, 0x03e0, 0x001f, 0] : [0xff0000, 0xff00, 0xff, bits === 32 && icon ? 0xff000000 : 0];
  let after = header;
  if (compression === BITFIELDS || compression === ALPHA_BITFIELDS) {
    const count = header >= 56 || compression === ALPHA_BITFIELDS ? 4 : 3;
    if (dib.length < 40 + count * 4) throw damaged();
    masks = [0, 1, 2, 3].map((index) => (index < count ? dib.readUInt32LE(40 + index * 4) : 0));
    after = Math.max(header, 40 + count * 4);
  }

  const palette: [number, number, number][] = [];
  if (bits <= 8) {
    const entry = old ? 3 : 4;
    const count = Math.min((old ? 0 : dib.readUInt32LE(32)) || 1 << bits, 1 << bits);
    for (let i = 0; i < count && after + entry <= dib.length; i++, after += entry) palette.push([dib[after + 2]!, dib[after + 1]!, dib[after]!]);
  }
  const start = pixels ?? after;
  if (start < header) throw damaged();
  const stride = Math.ceil((width * bits) / 32) * 4;
  const packed = compression === RLE8 || compression === RLE4;
  if (!packed && start + stride * height > dib.length) throw damaged();
  const indexes = packed ? unpackRle(dib, start, width, height, bits) : null;

  const out = Buffer.alloc(width * height * 4);
  const [red, green, blue, alpha] = masks.map((mask) => channel(mask)) as [ReturnType<typeof channel>, ReturnType<typeof channel>, ReturnType<typeof channel>, ReturnType<typeof channel>];
  let seen = false;
  for (let y = 0; y < height; y++) {
    const row = topDown ? y : height - 1 - y;
    let to = y * width * 4;
    for (let x = 0; x < width; x++, to += 4) {
      if (bits <= 8) {
        const place = start + row * stride + ((x * bits) >> 3);
        const index = indexes ? indexes[row * width + x]! : (dib[place]! >> (8 - bits - ((x * bits) & 7))) & ((1 << bits) - 1);
        const [r, g, b] = palette[index] ?? [0, 0, 0];
        out[to] = r;
        out[to + 1] = g;
        out[to + 2] = b;
        out[to + 3] = 255;
      } else if (bits === 24) {
        const from = start + row * stride + x * 3;
        out[to] = dib[from + 2]!;
        out[to + 1] = dib[from + 1]!;
        out[to + 2] = dib[from]!;
        out[to + 3] = 255;
      } else {
        const from = start + row * stride + (x * bits) / 8;
        const pixel = bits === 16 ? dib.readUInt16LE(from) : dib.readUInt32LE(from);
        out[to] = red(pixel);
        out[to + 1] = green(pixel);
        out[to + 2] = blue(pixel);
        const a = masks[3] ? alpha(pixel) : 255;
        out[to + 3] = a;
        if (a) seen = true;
      }
    }
  }
  // Many programs declare the channel and leave it empty. Nobody saves a picture that cannot be seen.
  const empty = bits === 32 && masks[3] !== 0 && !seen;
  if (empty) for (let at = 3; at < out.length; at += 4) out[at] = 255;
  if (icon && (bits < 32 || empty)) hideMasked(out, dib, start + stride * height, width, height);
  return { width, height, data: out };
}

/** Icons without transparency of their own have one more picture, of one bit for each pixel. */
function hideMasked(out: Buffer, dib: Buffer, start: number, width: number, height: number): void {
  const stride = Math.ceil(width / 32) * 4;
  if (start + stride * height > dib.length) return;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if ((dib[start + (height - 1 - y) * stride + (x >> 3)]! >> (7 - (x & 7))) & 1) out[(y * width + x) * 4 + 3] = 0;
    }
  }
}

export function readBmp(data: Buffer, maxPixels: number): Bitmap {
  if (data.length < FILE_HEADER + 16) throw damaged();
  const offset = data.readUInt32LE(10);
  return readDib(data.subarray(FILE_HEADER), offset ? offset - FILE_HEADER : null, false, maxPixels);
}

/** The largest picture of an icon: a whole PNG file, or one drawn here. */
export function readIco(data: Buffer, maxPixels: number): Bitmap | { png: Buffer } {
  const count = data.readUInt16LE(4);
  if (data.length < 6 + count * 16) throw damaged();
  const entries = Array.from({ length: count }, (_, index) => {
    const at = 6 + index * 16;
    // 0 is how 256 fits in one byte.
    return { area: (data[at] || 256) * (data[at + 1] || 256), bits: data.readUInt16LE(at + 6), size: data.readUInt32LE(at + 8), offset: data.readUInt32LE(at + 12) };
  }).sort((a, b) => b.area - a.area || b.bits - a.bits);
  const [best] = entries;
  if (!best || best.offset + best.size > data.length) throw damaged();
  const content = data.subarray(best.offset, best.offset + best.size);
  return content.subarray(1, 4).toString('latin1') === 'PNG' ? { png: content } : readDib(content, null, true, maxPixels);
}
