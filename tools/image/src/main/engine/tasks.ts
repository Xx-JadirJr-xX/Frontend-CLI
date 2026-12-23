import { readFile, stat } from 'node:fs/promises';
import type { ConvertOptions, EncodeOptions } from '@tool/shared/convert';
import { convert, decode, describe, encodePixels, preview } from './codec';
import { ImageError } from './errors';

/** A file of the user, or what came from somewhere without a file. */
export type Input = string | Uint8Array;

const MAX_FILE = 500_000_000;

async function read(input: Input): Promise<Buffer> {
  if (typeof input !== 'string') return Buffer.from(input.buffer, input.byteOffset, input.byteLength);
  const info = await stat(input).catch(() => null);
  if (!info?.isFile()) throw new ImageError('O arquivo não existe mais.');
  if (info.size > MAX_FILE) throw new ImageError('O arquivo tem mais de 500 MB.');
  try {
    return await readFile(input);
  } catch {
    throw new ImageError('O Windows não deixou ler este arquivo.');
  }
}

/** What the engine does. Each one takes and gives only what can cross from one process to another. */
export const TASKS = {
  describe: async (input: Input, side: number) => describe(await read(input), side),
  convert: async (input: Input, options: ConvertOptions) => convert(await read(input), options),
  preview: async (input: Input, options: ConvertOptions) => preview(await read(input), options),
  decode: async (input: Input) => decode(await read(input)),
  encode: async (pixels: { width: number; height: number; data: Uint8Array }, options: EncodeOptions, original: Input) =>
    encodePixels({ ...pixels, data: await read(pixels.data) }, options, await read(original)),
};

export type Tasks = typeof TASKS;
export type TaskName = keyof Tasks;

export interface Request {
  id: number;
  task: TaskName;
  args: unknown[];
}

export type Reply = { id: number; result: unknown } | { id: number; error: string };
