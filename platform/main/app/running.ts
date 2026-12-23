import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import type { Activity } from '@platform/shared/ipc';
import { replaceFile } from '../replace-file';

const entry = z.object({ pid: z.number().int().positive(), activity: z.object({ text: z.string().max(200), tone: z.enum(['info', 'warn']) }).nullable() });

const alive = (pid: number) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'EPERM';
  }
};

/** Tells the workstation that this app is open and what is going on in it. */
export class Presence {
  private readonly folder: string;
  private readonly file: string;

  constructor(root: string, id: string) {
    this.folder = join(root, 'running');
    this.file = join(this.folder, `${id}.json`);
    this.set(null);
  }

  set(activity: Activity | null): void {
    mkdirSync(this.folder, { recursive: true });
    writeFileSync(`${this.file}.tmp`, JSON.stringify({ pid: process.pid, activity }));
    replaceFile(`${this.file}.tmp`, this.file);
  }

  clear(): void {
    rmSync(this.file, { force: true });
  }
}

/** The tools that are open now. One that crashed leaves its file behind, but its process is gone. */
export function readRunning(root: string): Record<string, Activity | null> {
  const folder = join(root, 'running');
  let files: string[] = [];
  try {
    files = readdirSync(folder).filter((file) => file.endsWith('.json'));
  } catch {
    // Nothing was opened yet.
  }
  return Object.fromEntries(
    files.flatMap((file) => {
      try {
        const { pid, activity } = entry.parse(JSON.parse(readFileSync(join(folder, file), 'utf8')));
        return alive(pid) ? [[file.slice(0, -'.json'.length), activity]] : [];
      } catch {
        return [];
      }
    }),
  );
}
