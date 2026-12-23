import { z } from 'zod';
import { id, provider } from '@platform/main/validation';
import { MAX_COLORS, MAX_NAME, MAX_STEPS, MAX_STEPS_LENGTH, MAX_VARIATIONS } from '@tool/shared/drawing';
import { ICON_SET_IDS, type IconSetId } from '@tool/shared/icon-sets';
import { MAX_LENGTH } from '@tool/shared/svg/xml';
import { MAX_SIDE } from './export';

/** The page shows drawings written by others, so nothing it sends is taken on trust. */
export { id };

export const svg = z.string().min(1).max(MAX_LENGTH);
export const name = z.string().trim().min(1).max(MAX_NAME);
export const query = z.string().max(200);
export const limit = z.number().int().min(1).max(1000);
export const data = z.instanceof(Uint8Array);
export const decimals = z.number().int().min(0).max(4);
export const wish = z.string().trim().min(1).max(4000);

const color = z.string().regex(/^#[0-9a-f]{6}$/i);
const option = z.string().min(1).max(200).nullable();
export const ai = z.object({ provider, model: option, effort: option });

export const request = z.object({
  description: wish,
  style: z.enum(['line', 'solid', 'duotone', 'free']),
  grid: z.number().int().min(8).max(1024),
  colors: z.array(color).max(MAX_COLORS),
  variations: z.number().int().min(1).max(MAX_VARIATIONS),
  image: z.object({ id, name: z.string().max(300) }).nullable(),
  like: z.object({ id, name: z.string().max(300) }).nullable(),
});

export const content = z
  .object({
    name,
    steps: z.array(z.object({ svg, label: z.string().max(4000) })).min(1).max(MAX_STEPS),
    at: z.number().int().min(0),
    // What is being typed can be wrong in any way, but not without end.
    code: z.string().max(2 * MAX_LENGTH).nullable(),
  })
  .refine(({ steps, at }) => at < steps.length)
  .refine(({ steps }) => steps.reduce((sum, step) => sum + step.svg.length, 0) <= MAX_STEPS_LENGTH + 2 * MAX_LENGTH);

export const png = z.object({ width: z.number().int().min(1).max(MAX_SIDE), background: color.nullable(), ink: color });
export const reactFile = z.object({ name: z.string().min(1).max(200), typescript: z.boolean() });
export const sets = z.array(z.enum(ICON_SET_IDS as [IconSetId, ...IconSetId[]])).min(1).max(ICON_SET_IDS.length);
export const icons = z.object({ name, background: color, transparent: z.boolean(), scale: z.number().min(0.3).max(2), ink: color });
