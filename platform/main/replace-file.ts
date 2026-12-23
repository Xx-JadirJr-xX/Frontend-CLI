import { renameSync } from 'node:fs';

const TRIES = 10;
const PAUSE = 25;

/**
 * Puts a finished file in the place of another, in one step. On Windows an antivirus, an indexer or
 * another tool can hold the old one for a moment, and then the whole thing would fail for nothing.
 */
export function replaceFile(from: string, to: string, rename: (from: string, to: string) => void = renameSync): void {
  for (let left = TRIES; ; left -= 1) {
    try {
      return rename(from, to);
    } catch (error) {
      const { code = '' } = error as NodeJS.ErrnoException;
      if (left <= 1 || !['EPERM', 'EACCES', 'EBUSY'].includes(code)) throw error;
      // Waits here on purpose: whoever asked expects it to be saved on return, and it is a blink of an eye.
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, PAUSE);
    }
  }
}
