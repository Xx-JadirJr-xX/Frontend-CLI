import { randomUUID } from 'node:crypto';
import { rename, rm, writeFile } from 'node:fs/promises';
import { setTimeout as sleep } from 'node:timers/promises';

const HELD = new Set(['EPERM', 'EACCES', 'EBUSY']);
/** Milliseconds between the attempts, about two seconds in all. */
const WAITS = [20, 40, 80, 160, 300, 400, 500, 500];

/**
 * Windows does not replace what is open, even if only to be read: by an antivirus, or by this tool when it
 * lists the reviews. It waits without blocking, because a read of our own only ends if the process goes on.
 */
export async function patientRename(from: string, to: string): Promise<void> {
  for (const wait of WAITS) {
    try {
      return await rename(from, to);
    } catch (error) {
      if (!HELD.has((error as NodeJS.ErrnoException).code ?? '')) throw error;
      await sleep(wait);
    }
  }
  return rename(from, to);
}

/** Never leaves half a file behind: the old one stays until the new one is complete. */
export async function replaceFile(path: string, content: string): Promise<void> {
  const draft = `${path}.${randomUUID()}.tmp`;
  await writeFile(draft, content);
  await patientRename(draft, path).catch(async (error: unknown) => {
    await rm(draft, { force: true });
    throw error;
  });
}
