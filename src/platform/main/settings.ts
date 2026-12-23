import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import { z } from 'zod';
import { ACCELERATOR } from '@platform/shared/accelerator';
import { DEFAULT_SETTINGS, SIZE_RANGE, type AppSettings, type SettingsChange } from '@platform/shared/settings';
import { TOOL_IDS } from '@platform/shared/tools';
import { settings as conversation } from './validation';

const size = z.number().int().min(SIZE_RANGE.min).max(SIZE_RANGE.max);

const fields = {
  theme: z.enum(['system', 'light', 'dark']),
  textSize: size,
  codeSize: size,
  notifications: z.boolean(),
  globalShortcut: z.string().regex(ACCELERATOR, 'Este atalho não pode ser usado.').nullable(),
  keepInTray: z.boolean(),
  lastTool: z.enum(TOOL_IDS).nullable(),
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

/** The user's preferences, in a file they can open and read. */
export class SettingsFile {
  private current: AppSettings;

  constructor(
    private readonly file: string,
    private readonly onChange: (settings: AppSettings) => void,
  ) {
    let saved: unknown;
    try {
      saved = JSON.parse(readFileSync(file, 'utf8'));
    } catch {
      // First start, or a file someone damaged by hand.
    }
    this.current = readSettings(saved);
  }

  get(): AppSettings {
    return this.current;
  }

  update({ defaults, ...changes }: SettingsChange): AppSettings {
    const { claude, codex } = this.current.defaults;
    const next = {
      ...this.current,
      ...changes,
      defaults: { claude: { ...claude, ...defaults?.claude }, codex: { ...codex, ...defaults?.codex } },
    };
    // Written aside and renamed, so a crash never leaves half a file.
    writeFileSync(`${this.file}.tmp`, `${JSON.stringify(next, null, 2)}\n`);
    renameSync(`${this.file}.tmp`, this.file);
    this.current = next;
    this.onChange(next);
    return next;
  }
}
