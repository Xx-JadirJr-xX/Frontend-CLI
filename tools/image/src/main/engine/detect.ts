import type { InputFormat } from '@tool/shared/convert';
import { ImageError } from './errors';

const startsWith = (data: Buffer, ...bytes: number[]) => bytes.every((byte, index) => data[index] === byte);
const text = (data: Buffer, from: number, to: number) => data.subarray(from, to).toString('latin1');

const HEIC_BRANDS = new Set(['heic', 'heix', 'heim', 'heis', 'hevc', 'hevx']);

/** The brands of a file in the family of AVIF and HEIC: the main one, then those it is compatible with. */
function brandsOf(data: Buffer): string[] {
  if (text(data, 4, 8) !== 'ftyp') return [];
  const end = Math.min(data.readUInt32BE(0), data.length, 256);
  const brands = [text(data, 8, 12)];
  for (let at = 16; at + 4 <= end; at += 4) brands.push(text(data, at, at + 4));
  return brands;
}

function isSvg(data: Buffer): boolean {
  const wide = startsWith(data, 0xff, 0xfe);
  const beginning = data.subarray(0, 8192).toString(wide ? 'utf16le' : 'utf8').replace(/^\ufeff/, '').trimStart();
  return beginning.startsWith('<') && /<(?:\w+:)?svg[\s>]/.test(beginning);
}

/** Recognises a picture by how it begins. The name of a file often says something else. */
export function detectFormat(data: Buffer): InputFormat {
  if (!data.length) throw new ImageError('O arquivo está vazio.');
  if (startsWith(data, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return 'png';
  if (startsWith(data, 0xff, 0xd8, 0xff)) return 'jpeg';
  if (text(data, 0, 4) === 'GIF8') return 'gif';
  if (text(data, 0, 4) === 'RIFF' && text(data, 8, 12) === 'WEBP') return 'webp';
  if (startsWith(data, 0x49, 0x49, 0x2a, 0) || startsWith(data, 0x4d, 0x4d, 0, 0x2a) || startsWith(data, 0x49, 0x49, 0x2b, 0) || startsWith(data, 0x4d, 0x4d, 0, 0x2b)) return 'tiff';
  if (text(data, 0, 2) === 'BM') return 'bmp';
  if (startsWith(data, 0, 0, 1, 0) && data.length > 6 && data[4]) return 'ico';
  const brands = brandsOf(data);
  if (brands.some((brand) => brand === 'avif' || brand === 'avis')) return 'avif';
  if (brands.some((brand) => HEIC_BRANDS.has(brand))) throw new ImageError('Fotos em HEIC ainda não são aceitas. Exporte-a do celular como JPEG.');
  if (isSvg(data)) return 'svg';
  throw new ImageError('Este arquivo não é uma imagem conhecida.');
}
