import { z } from 'zod';
import { PROVIDER_IDS } from '@shared/provider';

/** The interface renders text written by the models, so nothing it sends is taken on trust. */
const text = z.string().trim().min(1).max(1_000_000);
const option = z.string().min(1).max(200).nullable();

export const provider = z.enum(PROVIDER_IDS as ['claude', 'codex']);
export const id = z.string().min(1).max(200);
export const message = text;

export const settings = z.object({
  model: option,
  effort: option,
  permission: z.enum(['plan', 'ask', 'edits']),
});

export const newSession = z.object({ provider, cwd: z.string().min(1).max(4096), settings, prompt: text });

export const answer = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('decision'),
    decision: z.enum(['allow', 'allow-session', 'deny']),
    message: z.string().max(20_000).optional(),
  }),
  z.object({ kind: z.literal('answers'), answers: z.record(z.string(), z.array(z.string().max(20_000)).max(20)) }),
]);

export function isWebUrl(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  try {
    return ['https:', 'http:'].includes(new URL(value).protocol);
  } catch {
    return false;
  }
}
