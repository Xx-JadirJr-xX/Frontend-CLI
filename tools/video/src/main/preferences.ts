import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import { z } from 'zod';

const shape = z.object({ outputFolder: z.string().nullable().default(null) });

/** What the main process has to remember. The page keeps its own choices. */
export class Preferences {
  private value: z.infer<typeof shape>;

  constructor(private readonly file: string) {
    try {
      this.value = shape.parse(JSON.parse(readFileSync(file, 'utf8')));
    } catch {
      this.value = shape.parse({});
    }
  }

  /** null means next to each original. */
  get outputFolder(): string | null {
    return this.value.outputFolder;
  }

  setOutputFolder(outputFolder: string | null): void {
    this.value = { ...this.value, outputFolder };
    writeFileSync(`${this.file}.tmp`, JSON.stringify(this.value));
    renameSync(`${this.file}.tmp`, this.file);
  }
}
