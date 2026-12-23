import { create } from 'zustand';
import { lineEnding } from '@platform/renderer/code/lineEnding';
import { reportUnsaved } from '@platform/renderer/unsaved';
import { isDirty, plain, refresh, type OpenInstructions } from './merge';

/** Kept outside the screen, so what was written is still there after looking at a conversation. */
export const useInstructions = create<{ files: Record<string, OpenInstructions> }>()(() => ({ files: {} }));

useInstructions.subscribe(({ files }) => reportUnsaved('instructions', Object.values(files).filter(isDirty).length));

const put = (file: OpenInstructions) => useInstructions.setState(({ files }) => ({ files: { ...files, [file.path]: file } }));

/**
 * Reads the files of a project and the user's own. Resolves to their paths, in order. One with changes
 * stays there when the agent starts reading another in its place, as when `AGENTS.override.md` appears.
 */
export async function loadInstructions(cwd: string | null): Promise<string[]> {
  const list = await window.app.readInstructions(cwd);
  const { files } = useInstructions.getState();
  for (const read of list) put(refresh(files[read.path], read, read.scope === 'project' ? cwd : null));
  const paths = list.map(({ path }) => path);
  const left = Object.values(files).filter((file) => isDirty(file) && (file.cwd === null || file.cwd === cwd) && !paths.includes(file.path));
  return [...paths, ...left.map(({ path }) => path)];
}

export function write(path: string, draft: string): void {
  const file = useInstructions.getState().files[path];
  if (file) put({ ...file, draft });
}

export async function saveInstructions(path: string): Promise<void> {
  const file = useInstructions.getState().files[path];
  if (!file) return;
  const text = lineEnding(file.text ?? '') === '\r\n' ? file.draft.replaceAll('\n', '\r\n') : file.draft;
  try {
    await window.app.writeInstructions(file.provider, file.cwd, file.text, text);
  } catch (error) {
    // The usual reason is that someone else changed it. Then the screen offers both versions.
    await loadInstructions(file.cwd);
    if (useInstructions.getState().files[path]?.disk) return;
    throw error;
  }
  // The user may have gone on typing in the meantime.
  put({ ...useInstructions.getState().files[path]!, text, disk: null });
}

/** Settles a file that changed on both sides. */
export async function settleInstructions(path: string, keep: 'mine' | 'disk'): Promise<void> {
  const file = useInstructions.getState().files[path];
  if (!file?.disk) return;
  const { text } = file.disk;
  put({ ...file, text, disk: null, ...(keep === 'disk' && { draft: plain(text) }) });
  if (keep === 'mine') await saveInstructions(path);
}
