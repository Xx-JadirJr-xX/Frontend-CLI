import { z } from 'zod';
import type { Look } from '@tool/shared/look';

/** What the page scripts give back. The page may be anyone's, so nothing about it is taken for granted. */
const number = z.number().finite();
const rect = z.object({ x: number, y: number, width: number, height: number });
const font = z.object({
  color: z.string().max(9),
  fontSize: number,
  fontWeight: number,
  fontFamily: z.string().max(100),
  fontFingerprint: number,
  italic: z.boolean(),
  decoration: z.string().max(60),
  letterSpacing: number,
  lineHeight: number.nullable(),
});
const box = z.object({ background: z.string().max(9), picture: z.string().max(300), borders: z.array(z.string().max(40)).length(4), radius: z.array(number).length(4), shadow: z.string().max(300), outline: z.string().max(40) });

const look: z.ZodType<Look> = z.object({
  kind: z.enum(['page', 'box', 'text', 'image', 'field']),
  role: z.string().max(60),
  name: z.string().max(300),
  text: z.string().max(1000),
  rect,
  parent: z.number().int().min(-1),
  lines: z.number().int(),
  link: z.string().max(2000),
  state: z.string().max(100),
  opacity: number,
  font: font.nullable(),
  box: box.nullable(),
});

export const measurement = z.object({ size: z.object({ width: number, height: number }), full: z.boolean(), looks: z.array(look).max(5000) });

export const locator = z.object({ role: z.string().max(60), name: z.string().max(300), text: z.string().max(300), path: z.string().max(1500), x: number, y: number });

export const controls = z
  .array(
    locator.extend({
      kind: z.enum(['secret', 'select', 'field', 'press']),
      value: z.string().max(300),
      options: z.array(z.string().max(100)).max(50),
      link: z.string().max(2000),
      submits: z.boolean(),
      near: z.boolean(),
    }),
  )
  .max(300);
export type Control = z.infer<typeof controls>[number];

export const located = z.object({ x: number, y: number, by: z.enum(['name', 'text', 'path', 'place']), covered: z.boolean(), secret: z.boolean(), isField: z.boolean() });

export const recorded = z.discriminatedUnion('do', [
  z.object({ do: z.literal('click'), on: locator, submits: z.boolean().default(false) }),
  z.object({ do: z.literal('type'), on: locator, text: z.string().max(5000), secret: z.boolean() }),
  z.object({ do: z.literal('select'), on: locator, value: z.string().max(300) }),
  z.object({ do: z.literal('press'), key: z.enum(['Enter', 'Escape', 'ArrowDown', 'ArrowUp']) }),
]);
export type Recorded = z.infer<typeof recorded>;
