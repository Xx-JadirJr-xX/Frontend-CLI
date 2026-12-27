import { randomUUID } from 'node:crypto';
import { mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import type { Project, Run, RunSummary } from '@tool/shared/model';
import * as valid from './validation';

/** More than enough to see what changed. The pictures of each one take a few MB. */
const KEPT_RUNS = 20;

const HELD = new Set(['EPERM', 'EACCES', 'EBUSY']);
/** Milliseconds between the attempts, about two seconds in all. */
const WAITS = [20, 40, 80, 160, 300, 400, 500, 500];

/**
 * Windows does not replace what is open, even if only to be read: by an antivirus, or by this tool when it
 * lists the reviews. It waits without blocking, because a read of our own only ends if the process goes on.
 */
async function patientRename(from: string, to: string): Promise<void> {
  for (const wait of WAITS) {
    try {
      return await rename(from, to);
    } catch (error) {
      if (!HELD.has((error as NodeJS.ErrnoException).code ?? '')) throw error;
      await sleep(wait);
    }
  }
  return rename(from, to);
}

/** Never leaves half a file behind: the old one stays until the new one is complete. */
async function replaceFile(path: string, content: string): Promise<void> {
  const draft = `${path}.${randomUUID()}.tmp`;
  await writeFile(draft, content);
  await patientRename(draft, path).catch(async (error: unknown) => {
    await rm(draft, { force: true });
    throw error;
  });
}

/** What would be saved, as long as it can be read again: otherwise the review would disappear from the list. */
function readable(project: Project): Project {
  const { success, data, error } = valid.project.safeParse(project);
  if (success) return data;
  const [issue] = error.issues;
  if (issue?.code === 'too_big' && issue.path.join() === 'screens') throw new Error(`São telas demais para uma revisão. O limite é ${issue.maximum}.`);
  throw new Error(`Isto não pode ser guardado: ${issue?.path.join('.')}. ${issue?.message}`);
}

/** Projects of review as folders: `project.json`, a copy of the prototype, and one folder for each run. */
export class Store {
  /** Changes to the same project go one at a time, so none undoes another. */
  private readonly queues = new Map<string, Promise<unknown>>();

  constructor(private readonly root: string) {}

  folderOf = (id: string) => join(this.root, valid.id.parse(id));
  referenceOf = (id: string) => join(this.folderOf(id), 'reference');
  runFolder = (id: string, runId: string) => join(this.folderOf(id), 'runs', valid.id.parse(runId));

  /** The latest ones first. One that cannot be read stays on the disk, and out of the list. */
  async list(): Promise<Project[]> {
    const names = await readdir(this.root).catch(() => []);
    const found = await Promise.all(names.map((name) => this.read(name).catch(() => null)));
    return found.filter((project) => project !== null).sort((a, b) => b.updatedAt - a.updatedAt);
  }

  async read(id: string): Promise<Project> {
    const text = await readFile(join(this.folderOf(id), 'project.json'), 'utf8').catch(() => {
      throw new Error('Esta revisão não existe mais.');
    });
    return valid.project.parse(JSON.parse(text));
  }

  async create(project: Project): Promise<void> {
    const content = JSON.stringify(readable(project), null, 2);
    await mkdir(this.folderOf(project.id), { recursive: true });
    await replaceFile(join(this.folderOf(project.id), 'project.json'), content);
  }

  change(id: string, change: (project: Project) => Project): Promise<Project> {
    return this.inOrder(id, async () => {
      const next = readable({ ...change(await this.read(id)), id, updatedAt: Date.now() });
      await replaceFile(join(this.folderOf(id), 'project.json'), JSON.stringify(next, null, 2));
      return next;
    });
  }

  /** Puts another copy of the prototype in place of the one in use, which comes back if anything goes wrong. */
  async replaceReference(id: string, draft: string, change: (project: Project) => Project): Promise<Project> {
    const current = this.referenceOf(id);
    const old = `${draft}-old`;
    await patientRename(current, old);
    let project: Project;
    try {
      await patientRename(draft, current);
      project = await this.change(id, change);
    } catch (error) {
      await rm(current, { recursive: true, force: true });
      await patientRename(old, current);
      throw error;
    }
    await rm(old, { recursive: true, force: true }).catch(() => {});
    return project;
  }

  private inOrder<T>(id: string, work: () => Promise<T>): Promise<T> {
    const next = (this.queues.get(id) ?? Promise.resolve()).then(work, work);
    this.queues.set(id, next.catch(() => {}));
    return next;
  }

  /** The latest ones first. */
  async runs(id: string): Promise<RunSummary[]> {
    const names = await readdir(join(this.folderOf(id), 'runs')).catch(() => []);
    return names
      .map((name) => ({ id: name, at: Number(name.split('-')[0]) }))
      .filter(({ at }) => at > 0)
      .sort((a, b) => b.at - a.at);
  }

  async readRun(id: string, runId: string): Promise<Run> {
    const text = await readFile(join(this.runFolder(id, runId), 'run.json'), 'utf8').catch(() => {
      throw new Error('Esta execução não existe mais.');
    });
    return valid.run.parse(JSON.parse(text));
  }

  async saveRun(id: string, run: Run): Promise<void> {
    await this.inOrder(id, () => replaceFile(join(this.runFolder(id, run.id), 'run.json'), JSON.stringify(run)));
  }

  async startRun(id: string): Promise<{ id: string; at: number; folder: string }> {
    const at = Date.now();
    const runId = `${at}-${randomUUID().slice(0, 8)}`;
    const folder = this.runFolder(id, runId);
    await mkdir(folder, { recursive: true });
    return { id: runId, at, folder };
  }

  removeRun = (id: string, runId: string) => rm(this.runFolder(id, runId), { recursive: true, force: true });

  /** Never the last time that a screen was compared: without it the screen would count as never seen. */
  async removeOldRuns(id: string): Promise<void> {
    const left = new Set((await this.read(id)).screens.map((screen) => screen.id));
    for (const [at, { id: runId }] of (await this.runs(id)).entries()) {
      const found = (await this.readRun(id, runId).catch(() => null))?.screens.filter(({ screenId }) => left.delete(screenId)) ?? [];
      if (at >= KEPT_RUNS && !found.length) await this.removeRun(id, runId);
    }
  }
}
