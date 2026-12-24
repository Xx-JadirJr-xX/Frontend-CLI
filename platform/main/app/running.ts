import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import type { Activity } from '@platform/shared/ipc';
import { replaceFile } from '../replace-file';
import type { DoorAddress } from './agent-door';

const entry = z.object({ pid: z.number().int().positive(), activity: z.object({ text: z.string().max(200), tone: z.enum(['info', 'warn']) }).nullable(), door: z.object({ pipe: z.string(), key: z.string() }).optional() });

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
  private activity: Activity | null = null;
  private door: DoorAddress | undefined;

  constructor(root: string, id: string) {
    this.folder = join(root, 'running');
    this.file = join(this.folder, `${id}.json`);
    this.set(null);
  }

  set(activity: Activity | null): void {
    this.activity = activity;
    this.write();
  }

  /** Tells where an agent can reach this app. */
  setDoor(door: DoorAddress): void {
    this.door = door;
    this.write();
  }

  private write(): void {
    mkdirSync(this.folder, { recursive: true });
    // It has the key of the door. The mode only counts for a new file, so not one that a crash left.
    rmSync(`${this.file}.tmp`, { force: true });
    writeFileSync(`${this.file}.tmp`, JSON.stringify({ pid: process.pid, activity: this.activity, door: this.door }), { mode: 0o600 });
    replaceFile(`${this.file}.tmp`, this.file);
  }

  clear(): void {
    rmSync(this.file, { force: true });
  }
}

function readEntry(root: string, id: string): z.infer<typeof entry> | null {
  try {
    const found = entry.parse(JSON.parse(readFileSync(join(root, 'running', `${id}.json`), 'utf8')));
    return alive(found.pid) ? found : null;
  } catch {
    return null;
  }
}

/** The tools that are open now. One that crashed leaves its file behind, but its process is gone. */
export function readRunning(root: string): Record<string, Activity | null> {
  let files: string[] = [];
  try {
    files = readdirSync(join(root, 'running')).filter((file) => file.endsWith('.json'));
  } catch {
    // Nothing was opened yet.
  }
  return Object.fromEntries(
    files.flatMap((file) => {
      const id = file.slice(0, -'.json'.length);
      const found = readEntry(root, id);
      return found ? [[id, found.activity]] : [];
    }),
  );
}

/** Where an agent can reach a tool. null while it is closed, or still opening. */
export const readDoor = (root: string, id: string): DoorAddress | null => readEntry(root, id)?.door ?? null;
