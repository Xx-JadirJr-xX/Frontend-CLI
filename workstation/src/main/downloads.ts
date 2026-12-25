import { rename, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { readRunning } from '@platform/main/app/running';

/**
 * Until version 0.4.0 the tools were downloaded, into a folder with nothing else in it. They now come
 * with the workstation. What the user made with them is somewhere else, in `data`.
 */
export async function removeDownloads(root: string): Promise<void> {
  // One of those may still be open, and reads its files as it needs them. It goes away the next time.
  if (Object.keys(readRunning(root)).some((id) => id !== 'workstation')) return;
  const leaving = join(root, 'tools.old');
  // Renamed first, so that what is in use on Windows stays whole.
  await rename(join(root, 'tools'), leaving).catch(() => {});
  await rm(leaving, { recursive: true, force: true }).catch(() => {});
}
