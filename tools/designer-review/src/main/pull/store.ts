import { randomUUID } from 'node:crypto';
import { mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Pull } from '@tool/shared/pull';
import * as valid from '../validation';

/** The pull requests as folders, each one with a `pull.json`. */
export class PullStore {
  /** One at a time, so the last one written is the last one that was asked for. */
  private last: Promise<unknown> = Promise.resolve();

  constructor(private readonly root: string) {}

  folderOf = (id: string) => join(this.root, valid.id.parse(id));

  /** The latest ones first. One that cannot be read stays on the disk, and out of the list. */
  async list(): Promise<Pull[]> {
    const names = await readdir(this.root).catch(() => []);
    const found = await Promise.all(names.map((name) => this.read(name).catch(() => null)));
    return found.filter((pull) => pull !== null).sort((a, b) => b.updatedAt - a.updatedAt);
  }

  async read(id: string): Promise<Pull> {
    const text = await readFile(join(this.folderOf(id), 'pull.json'), 'utf8').catch(() => {
      throw new Error('Esta revisão de PR não existe mais.');
    });
    return valid.pull.parse(JSON.parse(text));
  }

  write(pull: Pull): Promise<void> {
    const content = JSON.stringify(valid.pull.parse(pull), null, 2);
    const path = join(this.folderOf(pull.id), 'pull.json');
    const next = this.last.then(async () => {
      await mkdir(this.folderOf(pull.id), { recursive: true });
      const draft = `${path}.${randomUUID()}.tmp`;
      await writeFile(draft, content);
      await rename(draft, path).catch(async (error: unknown) => {
        await rm(draft, { force: true });
        throw error;
      });
    });
    this.last = next.catch(() => {});
    return next;
  }
}
