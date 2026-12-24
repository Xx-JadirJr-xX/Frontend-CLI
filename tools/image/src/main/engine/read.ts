import { readFile, stat } from 'node:fs/promises';
import { ImageError } from './errors';

/** A file of the user, or what came from somewhere without a file. */
export type Input = string | Uint8Array;

const MAX_FILE = 500_000_000;

/** Refuses what is too large before it takes the memory. */
export async function read(input: Input): Promise<Buffer> {
  if (typeof input !== 'string') return Buffer.from(input.buffer, input.byteOffset, input.byteLength);
  const info = await stat(input).catch(() => null);
  if (info?.isDirectory()) throw new ImageError('Isto é uma pasta. O editor abre uma imagem de cada vez. Para várias, use Converter.');
  if (!info?.isFile()) throw new ImageError('O arquivo não existe mais.');
  if (info.size > MAX_FILE) throw new ImageError('O arquivo tem mais de 500 MB.');
  try {
    return await readFile(input);
  } catch {
    throw new ImageError('O sistema não deixou ler este arquivo.');
  }
}
