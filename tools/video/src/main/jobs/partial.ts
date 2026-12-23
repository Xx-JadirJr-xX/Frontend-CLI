import { randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { link, mkdir, open, rename, rm, stat, unlink } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { z } from 'zod';

const NAME = /\.parcial-[0-9a-f]{8}$/;

/**
 * The folders where jobs write until they are done. They are next to the result, so that moving
 * it out is immediate, and they are written down, so that a crash does not leave them there forever.
 */
export class Partials {
  private readonly open = new Set<string>();

  constructor(private readonly file: string) {}

  /** What an earlier run left. Only folders with the name that this class gives are removed. */
  async removeLeftovers(): Promise<void> {
    let left: string[] = [];
    try {
      left = z.array(z.string()).parse(JSON.parse(readFileSync(this.file, 'utf8')));
    } catch {
      // There was none.
    }
    for (const folder of left) if (NAME.test(basename(folder))) await this.remove(folder);
    this.write();
  }

  async create(place: string, name: string): Promise<string> {
    const folder = join(place, `${name.slice(0, 40).trim()}.parcial-${randomBytes(4).toString('hex')}`);
    // First on the list, then on the disk.
    this.open.add(folder);
    this.write();
    await mkdir(folder);
    return folder;
  }

  async remove(folder: string): Promise<void> {
    // An antivirus can hold a new file for a moment.
    const gone = await rm(folder, { recursive: true, force: true, maxRetries: 8, retryDelay: 100 }).then(
      () => true,
      () => false,
    );
    if (gone) this.open.delete(folder);
    else this.open.add(folder);
    this.write();
  }

  private write(): void {
    mkdirSync(join(this.file, '..'), { recursive: true });
    writeFileSync(`${this.file}.tmp`, JSON.stringify([...this.open]));
    renameSync(`${this.file}.tmp`, this.file);
  }
}

/** Gives a finished file its name, or the next one that is free. Nothing is ever replaced. Only the tests give a `giveName`. */
export async function publish(file: string, folder: string, name: string, extension: string, giveName: typeof link = link): Promise<string> {
  for (let count = 1; ; count += 1) {
    const target = join(folder, `${name}${count === 1 ? '' : ` (${count})`}.${extension}`);
    try {
      // A second name for the finished file, all at once, and only if nobody has it.
      await giveName(file, target);
      await unlink(file).catch(() => {});
      return target;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'EEXIST') continue;
      // Memory cards and some network drives do not have it.
    }
    try {
      // There, the name is taken first by an empty file, for the instant until the finished one replaces it.
      await (await open(target, 'wx')).close();
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'EEXIST') continue;
      throw error;
    }
    for (let left = 10; ; left -= 1) {
      try {
        await rename(file, target);
        return target;
      } catch (error) {
        if (!left) {
          // Still the empty one from above.
          if ((await stat(target)).size === 0) await rm(target, { force: true });
          throw error;
        }
        await sleep(100);
      }
    }
  }
}

/** A name that Windows takes, from one that the user wrote. */
export function fileName(text: string): string {
  const clean = text
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, ' ')
    .replace(/\s+/g, ' ')
    .slice(0, 120)
    .replace(/[. ]+$/, '')
    .trim();
  return !clean || /^(?:con|prn|aux|nul|com\d|lpt\d)$/i.test(clean) ? `vídeo ${clean}`.trim() : clean;
}
