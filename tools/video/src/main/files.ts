import { rename, rm, writeFile } from 'node:fs/promises';
import { setTimeout as sleep } from 'node:timers/promises';

/** What Windows answers while an antivirus, an indexer or a backup has the file. */
const HELD = new Set(['EPERM', 'EACCES', 'EBUSY']);
/** Milliseconds between the attempts, about two seconds in all. */
const WAITS = [20, 40, 80, 160, 300, 400, 500, 500];

const isHeld = (error: unknown): boolean => HELD.has((error as NodeJS.ErrnoException).code ?? '');

/** Tries again for a short while when another program has the file. Any other error comes out at once. */
export async function patiently<T>(action: () => Promise<T>): Promise<T> {
  for (const wait of WAITS) {
    try {
      return await action();
    } catch (error) {
      if (!isHeld(error)) throw error;
      await sleep(wait);
    }
  }
  return action();
}

/** What is being written now. Two writes of the same file would share the same temporary one. */
const writing = new Map<string, Promise<void>>();

/**
 * Writes a file so that it is always whole: the new one takes the place of the old one only when it
 * is complete. If it fails, the old one is as it was. Only the tests give a `move`.
 */
export function writeWhole(path: string, text: string, move: typeof rename = rename): Promise<void> {
  const temporary = `${path}.tmp`;
  const work = (writing.get(path) ?? Promise.resolve())
    .catch(() => {})
    .then(async () => {
      try {
        await patiently(() => writeFile(temporary, text));
        await patiently(() => move(temporary, path));
      } catch (error) {
        await rm(temporary, { force: true }).catch(() => {});
        throw isHeld(error) ? new Error('O sistema não deixou gravar. Outro programa pode estar usando o arquivo.', { cause: error }) : error;
      }
    });
  writing.set(path, work);
  const done = () => {
    if (writing.get(path) === work) writing.delete(path);
  };
  work.then(done, done);
  return work;
}
