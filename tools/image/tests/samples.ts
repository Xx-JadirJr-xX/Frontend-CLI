// Pictures made for the tests. None comes from a real photo.
import sharp from 'sharp';

/** The colour of each corner says whether a picture is upside down or turned. */
export const CORNERS = { topLeft: [255, 0, 0], topRight: [0, 255, 0], bottomLeft: [0, 0, 255], bottomRight: [255, 255, 0] } as const;

export function cornersRgba(width: number, height: number): Buffer {
  const data = Buffer.alloc(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const [r, g, b] = y < height / 2 ? (x < width / 2 ? CORNERS.topLeft : CORNERS.topRight) : x < width / 2 ? CORNERS.bottomLeft : CORNERS.bottomRight;
      data.set([r, g, b, 255], (y * width + x) * 4);
    }
  }
  return data;
}

export const corners = (width = 40, height = 20) => sharp(cornersRgba(width, height), { raw: { width, height, channels: 4 } });

/** Something that does not compress to nothing, as a photo would. */
export function noisy(width: number, height: number) {
  const data = Buffer.alloc(width * height * 3);
  for (let i = 0; i < data.length; i++) data[i] = 128 + Math.sin(i / 900) * 70 + ((i * 7919) % 41);
  return sharp(data, { raw: { width, height, channels: 3 } });
}

export const DETAILS = {
  IFD0: { Make: 'Marca Teste', Model: 'Modelo X', Artist: 'Autoria Teste', Copyright: 'Direitos Teste' },
  IFD2: { DateTimeOriginal: '2026:01:02 03:04:05', ExposureTime: '1/100', FNumber: '28/10', ISOSpeedRatings: '200' },
  IFD3: { GPSLatitudeRef: 'S', GPSLatitude: '23/1 30/1 0/1', GPSLongitudeRef: 'W', GPSLongitude: '46/1 30/1 0/1' },
};

/** The four corners of what was opened, as `[r, g, b]`. */
export function readCorners({ width, height, data }: { width: number; height: number; data: Uint8Array }) {
  const at = (x: number, y: number) => [...data.subarray((y * width + x) * 4, (y * width + x) * 4 + 3)];
  return { topLeft: at(1, 1), topRight: at(width - 2, 1), bottomLeft: at(1, height - 2), bottomRight: at(width - 2, height - 2) };
}

const u16 = (value: number) => [value & 255, (value >> 8) & 255];
const u32 = (value: number) => [...u16(value & 0xffff), ...u16(value >>> 16)];

interface DibOptions {
  bits: 1 | 4 | 8 | 16 | 24 | 32;
  topDown?: boolean;
  /** Adds the mask of an icon, with these pixels transparent. */
  mask?: (x: number, y: number) => boolean;
  masks?: [number, number, number, number];
  rle?: boolean;
}

/** The body of a BMP with the corners, in any depth. */
export function dib(width: number, height: number, { bits, topDown = false, mask, masks, rle = false }: DibOptions): Buffer {
  const rgba = cornersRgba(width, height);
  const colours = Object.values(CORNERS);
  const palette = bits <= 8 ? colours.slice(0, 1 << bits).flatMap(([r, g, b]) => [b, g, r, 0]) : [];
  const rows: number[][] = [];
  for (let y = 0; y < height; y++) {
    const row: number[] = [];
    let pending = 0;
    let filled = 0;
    for (let x = 0; x < width; x++) {
      const at = (y * width + x) * 4;
      const [r, g, b] = [rgba[at]!, rgba[at + 1]!, rgba[at + 2]!];
      if (bits <= 8) {
        const index = Math.max(0, colours.findIndex((colour) => colour[0] === r && colour[1] === g && colour[2] === b)) & ((1 << bits) - 1);
        pending = (pending << bits) | index;
        filled += bits;
        if (filled === 8 || x === width - 1) {
          row.push((pending << (8 - filled)) & 255);
          pending = 0;
          filled = 0;
        }
      } else if (bits === 24) row.push(b, g, r);
      else if (bits === 16) row.push(...u16(((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3)));
      else row.push(b, g, r, masks?.[3] ? 128 : 0);
    }
    if (rle) {
      // One run for each half, as the picture is made of two colours in each line.
      const half = width / 2;
      rows.push([half, row[0]!, half, row[half]!, 0, 0]);
    } else rows.push([...row, ...Array<number>((4 - (row.length % 4)) % 4).fill(0)]);
  }
  if (!topDown) rows.reverse();
  const maskRows = Array.from({ length: mask ? height : 0 }, (_, index) => {
    const row = Array<number>(Math.ceil(width / 32) * 4).fill(0);
    for (let x = 0; x < width; x++) if (mask!(x, height - 1 - index)) row[x >> 3]! |= 128 >> (x & 7);
    return row;
  });
  const compression = rle ? 1 : masks ? 3 : 0;
  const header = [...u32(masks ? 56 : 40), ...u32(width), ...u32((topDown ? -height : height) * (mask ? 2 : 1)), ...u16(1), ...u16(bits), ...u32(compression), ...u32(0), ...u32(0), ...u32(0), ...u32(palette.length / 4), ...u32(0)];
  return Buffer.from([...header, ...(masks ?? []).flatMap((value) => u32(value)), ...palette, ...rows.flat(), ...(rle ? [0, 1] : []), ...maskRows.flat()]);
}

export function bmp(width: number, height: number, options: DibOptions): Buffer {
  const body = dib(width, height, options);
  const palette = options.bits <= 8 ? Math.min(4, 1 << options.bits) * 4 : 0;
  const offset = 14 + (options.masks ? 56 : 40) + palette;
  return Buffer.concat([Buffer.from([0x42, 0x4d, ...u32(14 + body.length), ...u32(0), ...u32(offset)]), body]);
}

export function ico(...entries: { size: number; bits: number; content: Buffer }[]): Buffer {
  let offset = 6 + entries.length * 16;
  const list = entries.flatMap(({ size, bits, content }) => {
    const entry = [size & 255, size & 255, 0, 0, ...u16(1), ...u16(bits), ...u32(content.length), ...u32(offset)];
    offset += content.length;
    return entry;
  });
  return Buffer.concat([Buffer.from([...u16(0), ...u16(1), ...u16(entries.length), ...list]), ...entries.map(({ content }) => content)]);
}
