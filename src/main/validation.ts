import { z } from 'zod';
import { MAX_COMMITS } from '@shared/git';
import { PROVIDER_IDS } from '@shared/provider';

/** The interface renders text written by the models, so nothing it sends is taken on trust. */
const text = z.string().trim().min(1).max(1_000_000);
const option = z.string().min(1).max(200).nullable();

export const provider = z.enum(PROVIDER_IDS as ['claude', 'codex']);
export const id = z.string().min(1).max(200);
export const message = text;
export const path = z.string().max(4096);

export const settings = z.object({
  model: option,
  effort: option,
  permission: z.enum(['plan', 'ask', 'edits']),
});

export const origin = z.object({ sessionId: id, kind: z.enum(['review', 'continue']) });

export const newSession = z.object({ provider, cwd: z.string().min(1).max(4096), settings, prompt: text, isolate: z.boolean(), origin: origin.nullable() });

export const terminalData = z.string().max(1_000_000);
export const terminalSize = z.number().int().min(1).max(1000);

export const historyEntry = z.object({ provider, nativeId: id, title: z.string().max(100_000), updatedAt: z.number(), cwd: path.min(1) });

export const note = z.string().trim().max(2000);
export const integration = z.enum(['merge', 'rebase']);
export const side = z.enum(['ours', 'theirs']);
export const fileText = z.string().max(4_000_000);
export const commitLimit = z.number().int().min(1).max(MAX_COMMITS);
export const movedFile = z.object({ path: path.min(1), from: path.nullable() });

export const changedFile = z.object({ path: path.min(1), from: path.nullable(), untracked: z.boolean(), kind: z.enum(['add', 'update', 'delete', 'rename', 'conflict']) });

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
