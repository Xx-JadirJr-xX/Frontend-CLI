import { z } from 'zod';
import { PROVIDER_IDS } from '@platform/shared/provider';

/** The interface renders text written by the models, so nothing it sends is taken on trust. */
const option = z.string().min(1).max(200).nullable();

export const provider = z.enum(PROVIDER_IDS as ['claude', 'codex']);
export const id = z.string().min(1).max(200);
export const path = z.string().max(4096);
export const unsavedCount = z.number().int().min(0);
export const activity = z.object({ text: z.string().min(1).max(200), tone: z.enum(['info', 'warn']) });

/** What a conversation with an AI runs with. */
export const settings = z.object({
  model: option,
  effort: option,
  permission: z.enum(['plan', 'ask', 'edits']),
});

export function isWebUrl(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  try {
    return ['https:', 'http:'].includes(new URL(value).protocol);
  } catch {
    return false;
  }
}
