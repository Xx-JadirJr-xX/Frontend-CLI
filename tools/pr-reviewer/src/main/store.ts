import { mkdir, readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import { replaceFile } from '@platform/main/patient-file';
import type { Commands, Review } from '@tool/shared/review';
import * as valid from './validation';

const NAME = 'review.json';
const saved = z.record(z.string(), valid.commands);

/** The reviews as folders, each one with a `review.json`, its pictures and its logs. */
export class ReviewStore {
  /** One at a time, so the last one written is the last one that was asked for. */
  private last: Promise<unknown> = Promise.resolve();

  constructor(private readonly root: string) {}

  folderOf = (id: string) => join(this.root, 'reviews', valid.id.parse(id));
  picturesOf = (id: string) => join(this.folderOf(id), 'pictures');
  logsOf = (id: string) => join(this.folderOf(id), 'logs');

  private inTurn<T>(work: () => Promise<T>): Promise<T> {
    const next = this.last.then(work);
    this.last = next.catch(() => {});
    return next;
  }

  async create(review: Review): Promise<void> {
    await Promise.all([this.picturesOf(review.id), this.logsOf(review.id)].map((folder) => mkdir(folder, { recursive: true })));
    await this.write(review);
  }

  /** The latest ones first. One that cannot be read stays on the disk, and out of the list. */
  async list(): Promise<Review[]> {
    const names = await readdir(join(this.root, 'reviews')).catch(() => []);
    const found = await Promise.all(names.map((name) => this.read(name).catch(() => null)));
    return found.filter((review) => review !== null).sort((a, b) => b.startedAt - a.startedAt);
  }

  async read(id: string): Promise<Review> {
    const text = await readFile(join(this.folderOf(id), NAME), 'utf8').catch(() => {
      throw new Error('Esta revisão não existe mais.');
    });
    return valid.review.parse(JSON.parse(text));
  }

  write(review: Review): Promise<void> {
    const content = JSON.stringify(valid.review.parse(review), null, 2);
    return this.inTurn(() => replaceFile(join(this.folderOf(review.id), NAME), content));
  }

  // ---- The commands that were approved, by repository

  private readonly commandsFile = () => join(this.root, 'commands.json');
  async commands(): Promise<Record<string, Commands>> {
    const text = await readFile(this.commandsFile(), 'utf8').catch(() => null);
    if (text === null) return {};
    // Only suggestions: without them the AI finds the commands again.
    try {
      return saved.parse(JSON.parse(text));
    } catch {
      return {};
    }
  }
  /** `null` forgets them. */
  keepCommands(repo: string, commands: Commands | null): Promise<void> {
    return this.inTurn(async () => {
      const { [repo]: _, ...rest } = await this.commands();
      await mkdir(this.root, { recursive: true });
      await replaceFile(this.commandsFile(), JSON.stringify(commands ? { ...rest, [repo]: commands } : rest, null, 2));
    });
  }
}
