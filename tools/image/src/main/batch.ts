import { basename, dirname, join } from 'node:path';
import { FORMATS, type ConvertOptions, type OutputOptions } from '@tool/shared/convert';
import type { BatchResult, ImageEvent } from '@tool/shared/ipc';
import { fileName, withoutExtension } from '@tool/shared/naming';
import type { Engine } from './engine';
import { writeNew } from './files';
import type { PictureFile } from './pictures';

/** Each picture already uses every processor for part of the time. */
const AT_ONCE = 2;

interface Order {
  files: PictureFile[];
  options: ConvertOptions;
  output: OutputOptions;
  /** Where they go, unless each one stays next to its original. */
  folder: string | null;
}

/** Converts a list of files. One that fails says why and does not stop the others. */
export class Batch {
  private cancelled = false;
  private giveUp: () => void = () => {};
  private readonly stopped = new Promise<null>((resolve) => (this.giveUp = () => resolve(null)));
  private readonly result: BatchResult = { done: 0, failed: 0, before: 0, after: 0, cancelled: false };

  constructor(
    private readonly engine: Pick<Engine, 'run'>,
    private readonly tell: (event: ImageEvent) => void,
    /** Where each result went, to be shown in its folder. */
    private readonly onWritten: (id: string, path: string) => void,
  ) {}

  cancel(): void {
    this.cancelled = true;
    this.giveUp();
  }

  async run(order: Order): Promise<BatchResult> {
    const queue = [...order.files.entries()];
    const work = async () => {
      for (let next = queue.shift(); next && !this.cancelled; next = queue.shift()) await this.convert(next, order);
    };
    await Promise.all(Array.from({ length: AT_ONCE }, work));
    return { ...this.result, cancelled: this.cancelled };
  }

  private async convert([index, file]: [number, PictureFile], { options, output, folder }: Order): Promise<void> {
    const { id, path } = file;
    this.tell({ type: 'image:progress', id, status: 'working' });
    try {
      const converted = await Promise.race([this.engine.run('convert', path, options), this.stopped]);
      // From here on it is being written, and the end of the batch waits for it.
      if (!converted || this.cancelled) return;
      const { data, width, height } = converted;
      const name = fileName(output.name, { nome: withoutExtension(basename(path)), largura: width, altura: height, n: index + 1 });
      const target = output.place === 'folder' && folder ? join(folder, file.folder) : dirname(path);
      const written = await writeNew(target, name, FORMATS[options.format].extension, data);
      this.onWritten(id, written);
      this.result.done += 1;
      this.result.before += file.size;
      this.result.after += data.length;
      this.tell({ type: 'image:progress', id, status: 'done', name: basename(written), size: data.length, width, height });
    } catch (error) {
      if (this.cancelled) return;
      this.result.failed += 1;
      this.tell({ type: 'image:progress', id, status: 'failed', message: error instanceof Error ? error.message : String(error) });
    }
  }
}
