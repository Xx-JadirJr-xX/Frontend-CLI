import * as nodeFs from 'node:fs';
import { basename, dirname, join } from 'node:path';

/** The name of a copy: the version, and since 0.5.0 also the build. */
const COPY = /^\d+\.\d+\.\d+(?:-[a-z0-9]+)?$/;
/** One that was being made, with the process that did it, or being removed. */
const UNFINISHED = /^\d+\.\d+\.\d+(?:-[a-z0-9]+)?(?:\.\d+\.partial|\.old)$/;
/** Electron makes its own `app.asar` look like a folder, which could then not be copied as the file that it is. */
const { cp, mkdir, readdir, rename, rm } = (process.versions.electron ? (module.require('original-fs') as typeof nodeFs) : nodeFs).promises;

/** Set by the portable version, which takes itself out to a temporary folder and removes it on leaving. */
export const isPortable = (env: NodeJS.ProcessEnv = process.env) => Boolean(env.PORTABLE_EXECUTABLE_FILE);

/**
 * What runs the tools has to stay after the workstation closes. The portable version keeps a copy
 * of itself for that, with the tools, made once. The installed one already has a place of its own.
 */
export class Runtime {
  private making: Promise<string> | null = null;
  private readonly folder: string;

  constructor(
    root: string,
    private readonly current: string,
    private readonly executable = process.execPath,
    private readonly portable = isPortable(),
  ) {
    this.folder = join(root, 'runtime');
  }

  /** The program to open tools with. Takes some seconds the first time in the portable version. */
  find(): Promise<string> {
    if (!this.portable) return Promise.resolve(this.executable);
    this.making ??= this.make().catch((error: unknown) => {
      this.making = null;
      throw error;
    });
    return this.making;
  }

  /** Removes the copies made by older versions. Those in use are refused by Windows, and stay for the next time. */
  async tidy(): Promise<void> {
    await this.sweep();
    for (const name of await readdir(this.folder).catch(() => [] as string[])) {
      const own = join(this.folder, name) === dirname(this.executable);
      if (name === this.current || own || !COPY.test(name)) continue;
      // Renamed first: that fails as a whole when something in it is in use, so a running tool never loses half of it.
      const leaving = join(this.folder, `${name}.old`);
      await rename(join(this.folder, name), leaving).then(() => rm(leaving, { recursive: true, force: true }), () => {});
    }
  }

  /** What was being copied or removed when the program was closed. There is only one workstation at a time. */
  private async sweep(): Promise<void> {
    const left = (await readdir(this.folder).catch(() => [] as string[])).filter((name) => UNFINISHED.test(name));
    for (const name of left) await rm(join(this.folder, name), { recursive: true, force: true }).catch(() => {});
  }

  private async make(): Promise<string> {
    const target = join(this.folder, this.current);
    const program = join(target, basename(this.executable));
    // The folder only gets this name once it is complete.
    if ((await readdir(target).catch(() => [] as string[])).includes(basename(this.executable))) return program;
    await this.sweep();
    const partial = join(this.folder, `${this.current}.${process.pid}.partial`);
    await mkdir(this.folder, { recursive: true });
    try {
      await cp(dirname(this.executable), partial, { recursive: true });
      await rename(partial, target);
    } finally {
      await rm(partial, { recursive: true, force: true }).catch(() => {});
    }
    return program;
  }
}
