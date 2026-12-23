import { readFileSync, writeFileSync } from 'node:fs';
import { z } from 'zod';
import { ACCELERATOR } from '@platform/shared/accelerator';
import { DEFAULT_SETTINGS, SIZE_RANGE, type AppSettings, type SettingsChange } from '@platform/shared/settings';
import { replaceFile } from './replace-file';
import { settings as conversation } from './validation';

const size = z.number().int().min(SIZE_RANGE.min).max(SIZE_RANGE.max);

const fields = {
  theme: z.enum(['system', 'light', 'dark']),
  textSize: size,
  codeSize: size,
  notifications: z.boolean(),
  globalShortcut: z.string().regex(ACCELERATOR, 'Este atalho não pode ser usado.').nullable(),
  keepInTray: z.boolean(),
  welcomed: z.boolean(),
  defaults: z.object({ claude: conversation, codex: conversation }),
} satisfies Record<keyof AppSettings, z.ZodType>;

const conversationChange = conversation.partial().optional();

export const settingsChange = z
  .object({ ...fields, defaults: z.object({ claude: conversationChange, codex: conversationChange }) })
  .partial()
  .strict();

/** Reads each field on its own: one bad value, or one from another version, does not lose the others. */
export function readSettings(value: unknown): AppSettings {
  const source = typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};
  const valid = Object.entries(fields).flatMap(([key, schema]) => {
    const result = schema.safeParse(source[key]);
    return result.success ? [[key, result.data]] : [];
  });
  return { ...DEFAULT_SETTINGS, ...Object.fromEntries(valid) };
}

/** The user's preferences, in a file they can open and read. Every app that is open uses the same one. */
export class SettingsFile {
  private current: AppSettings;

  constructor(
    private readonly file: string,
    /** Also called when another app changes them. */
    private readonly onChange: (settings: AppSettings) => void,
  ) {
    this.current = this.read();
  }

  get(): AppSettings {
    return this.current;
  }

  /** Looks at the file from time to time. Returns how to stop. */
  follow(interval = 1000): () => void {
    // Read again each time, in place of watching for a change: a watch begins by looking at the file,
    // and what another app had written just before that would never be noticed.
    const looking = setInterval(() => this.set(this.read()), interval);
    looking.unref();
    return () => clearInterval(looking);
  }

  update({ defaults, ...changes }: SettingsChange): AppSettings {
    // From the file, which another app may have changed a moment ago.
    const latest = this.read();
    const { claude, codex } = latest.defaults;
    const next = {
      ...latest,
      ...changes,
      defaults: { claude: { ...claude, ...defaults?.claude }, codex: { ...codex, ...defaults?.codex } },
    };
    // Written aside and renamed, so a crash never leaves half a file. Each process has its own.
    const draft = `${this.file}.${process.pid}.tmp`;
    writeFileSync(draft, `${JSON.stringify(next, null, 2)}\n`);
    replaceFile(draft, this.file);
    this.set(next);
    return next;
  }

  private read(): AppSettings {
    try {
      return readSettings(JSON.parse(readFileSync(this.file, 'utf8')));
    } catch {
      // First start, or a file someone damaged by hand.
      return this.current ?? readSettings(null);
    }
  }

  private set(next: AppSettings): void {
    if (JSON.stringify(next) === JSON.stringify(this.current)) return;
    this.current = next;
    this.onChange(next);
  }
}
