import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import type { Edits } from '@tool/shared/edits';
import type { Work } from '@tool/shared/ipc';
import { remove, replaceFile } from './files';
import { edits as validEdits } from './validation';

const ID = /^[0-9a-f-]{36}$/;

const saved = z.object({ v: z.literal(1), name: z.string(), hash: z.string(), changedAt: z.number(), edits: validEdits });
type Saved = z.infer<typeof saved>;

export interface OpenWork {
  id: string;
  name: string;
  original: Buffer;
  edits: Edits | null;
  /** The copy of the original on the disk was seen to be right. */
  stored: boolean;
  /** Grows with each change, so a thumbnail made before one is not taken for the new one. */
  revision: number;
}

/** One, and the one before it: its last changes may still be on the way when another opens. */
const OPEN = 2;

const hashOf = (data: Uint8Array) => createHash('sha256').update(data).digest('hex');

/**
 * The images with edits to go on with. Each has a folder with a copy of the original, because the file
 * may change or be gone, and a picture from the clipboard never had one. The copy is made at the first
 * change, so an image that was only looked at leaves nothing behind.
 */
export class Works {
  /** Open now. What is not on the disk yet is only here. */
  private readonly current = new Map<string, OpenWork>();
  /** One write at a time, or an older one could arrive last. */
  private writing: Promise<unknown> = Promise.resolve();

  constructor(private readonly folder: string) {}

  /** Goes on with the edits of the same picture, if there are any. */
  async find(name: string, original: Buffer): Promise<OpenWork> {
    await this.writing;
    const hash = hashOf(original);
    for (const id of await this.ids()) {
      const work = await this.read(id);
      if (work?.hash === hash) return { id, name, original, edits: work.edits, stored: false, revision: 0 };
    }
    return { id: randomUUID(), name, original, edits: null, stored: false, revision: 0 };
  }

  async findSaved(id: string): Promise<OpenWork> {
    await this.writing;
    const work = await this.read(id);
    const original = work && (await readFile(join(this.place(id), 'original')).catch(() => null));
    // The points of the edits only make sense over the same picture.
    if (!original || hashOf(original) !== work.hash) throw new Error('A imagem guardada não pôde ser lida.');
    return { id, name: work.name, original, edits: work.edits, stored: true, revision: 0 };
  }

  get(id: string): OpenWork {
    const work = this.current.get(id);
    if (!work) throw new Error('Esta imagem não está mais aberta.');
    return work;
  }

  /** From here on it can be changed. Each one holds a whole file in memory, so the older ones leave. */
  open(work: OpenWork): void {
    this.current.delete(work.id);
    this.current.set(work.id, work);
    for (const id of [...this.current.keys()].slice(0, -OPEN)) this.current.delete(id);
  }

  save(id: string, edits: Edits): Promise<void> {
    const work = this.get(id);
    work.revision += 1;
    return this.queue(async () => {
      const place = this.place(id);
      // When it cannot be made, what comes next says why.
      await mkdir(place, { recursive: true }).catch(() => {});
      if (!work.stored) await replaceFile(join(place, 'original'), work.original);
      work.stored = true;
      const content: Saved = { v: 1, name: work.name, hash: hashOf(work.original), changedAt: Date.now(), edits };
      // It may show what was just hidden, and the program may close before there is another.
      await remove(join(place, 'thumbnail.webp'));
      await replaceFile(join(place, 'work.json'), JSON.stringify(content));
      work.edits = edits;
    });
  }

  /** `make` takes its time, and what it made is of no use if the edits changed meanwhile. */
  async saveThumbnail(id: string, make: () => Promise<Uint8Array>): Promise<void> {
    const work = this.get(id);
    const { revision } = work;
    await this.writing;
    // A picture that was never changed is not in the list.
    if (!work.edits) return;
    const data = await make();
    return this.queue(async () => {
      // The same image may have been opened again, and changed there.
      if (work.revision === revision && this.current.get(id) === work) await replaceFile(join(this.place(id), 'thumbnail.webp'), data);
    });
  }

  async list(): Promise<Work[]> {
    await this.writing;
    const works = await Promise.all(
      (await this.ids()).map(async (id) => {
        const work = await this.read(id);
        if (!work) return null;
        const thumbnail = await readFile(join(this.place(id), 'thumbnail.webp')).then((data) => new Uint8Array(data), () => null);
        return { id, name: work.name, changedAt: work.changedAt, thumbnail };
      }),
    );
    return works.filter((work) => work !== null).sort((a, b) => b.changedAt - a.changedAt);
  }

  delete(id: string): Promise<void> {
    return this.queue(async () => {
      this.current.delete(id);
      await remove(this.place(id));
    });
  }

  /** Waits for what is still being written. */
  async close(): Promise<void> {
    await this.writing;
  }

  private queue(write: () => Promise<void>): Promise<void> {
    const next = this.writing.then(write);
    this.writing = next.catch(() => {});
    return next;
  }

  private place(id: string): string {
    if (!ID.test(id)) throw new Error('Edição inválida.');
    return join(this.folder, id);
  }

  private async ids(): Promise<string[]> {
    return (await readdir(this.folder).catch(() => [])).filter((name) => ID.test(name));
  }

  private async read(id: string): Promise<Saved | null> {
    try {
      return saved.parse(JSON.parse(await readFile(join(this.place(id), 'work.json'), 'utf8')));
    } catch {
      return null;
    }
  }
}
