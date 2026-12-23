import type { ConvertOptions, EncodeOptions } from '@tool/shared/convert';
import { convert, decode, describe, encodePixels, preview } from './codec';
import { read, type Input } from './read';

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
