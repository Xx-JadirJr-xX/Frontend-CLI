import type { Instructions } from '@shared/extensions';

export interface OpenInstructions extends Instructions {
  /** The project it belongs to. null for the user's own. */
  cwd: string | null;
  /** What the user is writing, always with `\n`, as text fields have it. */
  draft: string;
  /** What is on disk now, when it changed while there were changes here. */
  disk: { text: string | null } | null;
}

/** As text fields have it. */
export const plain = (text: string | null) => (text ?? '').replaceAll('\r\n', '\n');
export const isDirty = ({ draft, text }: Pick<OpenInstructions, 'draft' | 'text'>) => draft !== plain(text);

/** Joins what was read from the disk with what the user has under way. */
export function refresh(open: OpenInstructions | undefined, read: Instructions, cwd: string | null): OpenInstructions {
  const fresh = { ...read, cwd, draft: plain(read.text), disk: null };
  if (!open || !isDirty(open) || open.draft === fresh.draft) return fresh;
  if (read.problem) return { ...open, problem: read.problem };
  // `text` stays what the user started from: it is what the next save is compared with.
  return { ...open, problem: null, disk: open.text === read.text ? null : { text: read.text } };
}
