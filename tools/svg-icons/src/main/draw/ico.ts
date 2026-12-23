import { encodePng, type Pixels } from './png';

/** From here on Windows expects a PNG inside the file. Smaller ones are bitmaps, which older programs also read. */
const PNG_FROM = 256;

/** The bitmap inside an icon: from the bottom up, with a second picture that says where it is transparent. */
function encodeBitmap({ width, height, data }: Pixels): Buffer {
  const maskStride = Math.ceil(width / 32) * 4;
  const header = Buffer.alloc(40);
  header.writeUInt32LE(40, 0);
  header.writeInt32LE(width, 4);
  // Both pictures count.
  header.writeInt32LE(height * 2, 8);
  header.writeUInt16LE(1, 12);
  header.writeUInt16LE(32, 14);
  header.writeUInt32LE(width * height * 4 + maskStride * height, 20);
  const colors = Buffer.alloc(width * height * 4);
  const mask = Buffer.alloc(maskStride * height);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const from = (y * width + x) * 4;
      const row = height - 1 - y;
      const to = (row * width + x) * 4;
      colors[to] = data[from + 2]!;
      colors[to + 1] = data[from + 1]!;
      colors[to + 2] = data[from]!;
      colors[to + 3] = data[from + 3]!;
      if (data[from + 3] === 0) mask[row * maskStride + (x >> 3)]! |= 0x80 >> (x & 7);
    }
  }
  return Buffer.concat([header, colors, mask]);
}

/** A Windows icon with a picture for each size. */
export function encodeIco(pictures: Pixels[]): Buffer {
  const images = pictures.map((picture) => (picture.width >= PNG_FROM ? encodePng(picture) : encodeBitmap(picture)));
  const head = Buffer.alloc(6 + images.length * 16);
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(images.length, 4);
  let offset = head.length;
  images.forEach((image, index) => {
    const { width, height } = pictures[index]!;
    if (width > 256 || height > 256) throw new Error('Um ícone do Windows vai até 256 pixels.');
    const at = 6 + index * 16;
    // 256 does not fit in a byte and is written as 0.
    head[at] = width % 256;
    head[at + 1] = height % 256;
    head.writeUInt16LE(1, at + 4);
    head.writeUInt16LE(32, at + 6);
    head.writeUInt32LE(image.length, at + 8);
    head.writeUInt32LE(offset, at + 12);
    offset += image.length;
  });
  return Buffer.concat([head, ...images]);
}
