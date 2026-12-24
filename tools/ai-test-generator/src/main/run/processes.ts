import { readdirSync, readFileSync } from 'node:fs';

/** What the processes of a run have in common on Linux, where there are no jobs: everything that is born in it inherits this. */
export const RUN_VARIABLE = 'DEV_WORKSTATION_RUN';

function isMarked(pid: string, mark: string): boolean {
  try {
    return readFileSync(`/proc/${pid}/environ`, 'utf8').split('\0').includes(`${RUN_VARIABLE}=${mark}`);
  } catch {
    // Of another user, or already gone.
    return false;
  }
}

/** Ends all of them, even those whose parent has already left. Looks again for the ones that were being born. */
export function endMarked(mark: string): void {
  for (let left = 5; left > 0; left -= 1) {
    const found = readdirSync('/proc').filter((name) => /^\d+$/.test(name) && isMarked(name, mark));
    if (!found.length) return;
    for (const pid of found) {
      try {
        process.kill(Number(pid), 'SIGKILL');
      } catch {
        // Already gone.
      }
    }
  }
}
