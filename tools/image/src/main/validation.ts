import { isAbsolute } from 'node:path';
import { z } from 'zod';
import { id } from '@platform/main/validation';
import { OUTPUT_FORMATS } from '@tool/shared/convert';
import { MAX_PIXELS, MAX_SIDE } from '@tool/shared/edits';
import { MAX_PICTURES } from './pictures';

export { id };
export const ids = z.array(id).max(MAX_PICTURES);
const color = z.string().regex(/^#[0-9a-f]{6}$/i);

const encodeFields = {
  format: z.enum(OUTPUT_FORMATS),
  quality: z.number().int().min(1).max(100),
  lossless: z.boolean(),
  keepDetails: z.boolean(),
  background: color,
};
export const encodeOptions = z.strictObject(encodeFields);
const limit = z.number().int().min(1).max(65_535).nullable();
export const convertOptions = z.strictObject({ ...encodeFields, maxWidth: limit, maxHeight: limit });
export const outputOptions = z.strictObject({ name: z.string().max(200), place: z.enum(['beside', 'folder']) });

const near = z.number().min(-1_000_000).max(1_000_000);
const side = z.number().int().min(1).max(MAX_SIDE);
const point = z.strictObject({ x: near, y: near });
const rect = z.strictObject({ x: near, y: near, width: near.min(0), height: near.min(0) });
const inMemory = [({ width, height }: { width: number; height: number }) => width * height <= MAX_PIXELS, 'A imagem ficaria grande demais.'] as const;

const shape = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('crop'), rect }),
  z.strictObject({ type: z.literal('turn'), quarters: z.union([z.literal(1), z.literal(2), z.literal(3)]) }),
  z.strictObject({ type: z.literal('flip'), axis: z.enum(['horizontal', 'vertical']) }),
  z.strictObject({ type: z.literal('straighten'), angle: z.number().min(-45).max(45) }),
  z.strictObject({ type: z.literal('resize'), width: side, height: side }).refine(...inMemory),
  z.strictObject({ type: z.literal('canvas'), width: side, height: side, x: near.int(), y: near.int(), color: color.nullable() }).refine(...inMemory),
]);

const both = z.number().min(-100).max(100);
const positive = z.number().min(0).max(100);
const base = { id, color };
const thickness = z.number().min(0).max(10_000);
const mark = z.discriminatedUnion('type', [
  z.strictObject({ ...base, type: z.literal('arrow'), from: point, to: point, width: thickness }),
  z.strictObject({ ...base, type: z.literal('box'), rect, width: thickness }),
  z.strictObject({ ...base, type: z.literal('text'), at: point, text: z.string().max(5000), size: thickness }),
  z.strictObject({ ...base, type: z.literal('number'), at: point, value: z.number().int().min(0).max(9999), size: thickness }),
  z.strictObject({ ...base, type: z.literal('hide'), rect, mode: z.enum(['blur', 'cover']) }),
]);

export const edits = z.strictObject({
  shapes: z.array(shape).max(500),
  adjust: z.strictObject({ brightness: both, contrast: both, saturation: both, temperature: both, sharpness: positive, blur: positive }),
  marks: z.array(mark).max(2000),
});

export const pixels = z
  .strictObject({ width: z.number().int().min(1), height: z.number().int().min(1), data: z.instanceof(Uint8Array) })
  .refine(...inMemory)
  .refine(({ width, height, data }) => data.byteLength === width * height * 4, 'Imagem inválida.');

/** From the preload script, for files the user dropped. */
export const path = z.string().min(1).max(4096).refine(isAbsolute);
export const paths = z.array(path).max(MAX_PICTURES);
