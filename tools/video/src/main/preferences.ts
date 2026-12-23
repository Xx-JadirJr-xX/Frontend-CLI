import { readFileSync } from 'node:fs';
import { z } from 'zod';
import { writeWhole } from './files';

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

  async setOutputFolder(outputFolder: string | null): Promise<void> {
    this.value = { ...this.value, outputFolder };
    await writeWhole(this.file, JSON.stringify(this.value));
  }
}
