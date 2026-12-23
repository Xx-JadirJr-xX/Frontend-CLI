import { createHash } from 'node:crypto';
import { createWriteStream, existsSync, readFileSync } from 'node:fs';
import { mkdir, readdir, rename, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { z } from 'zod';
import { compareVersions, RUNTIME, type ToolManifest, type ToolPackage } from '@platform/shared/package';
import { toolId, version } from './catalog';
import { unpack } from './unpack';

const manifest = z.object({ id: toolId, name: z.string().max(100), version, runtime: z.number().int() });

/** Windows and antivirus programs hold new files for a moment. */
const RETRIES = { recursive: true, force: true, maxRetries: 10, retryDelay: 200 };

/**
 * The tools on this computer, each version in its folder: `tools/<id>/<version>`. A folder only gets
 * that name once it is complete, so whatever has it can be opened.
 */
export class Installer {
  private readonly folder: string;

  constructor(root: string) {
    this.folder = join(root, 'tools');
  }

  /** The newest installed version that this workstation can run. */
  async find(id: string): Promise<{ version: string; path: string } | null> {
    const versions = (await this.versions(id)).sort((a, b) => compareVersions(b, a));
    for (const candidate of versions) {
      const path = join(this.folder, id, candidate);
      if (this.check(path, { id, version: candidate })) return { version: candidate, path };
    }
    return null;
  }

  async install(item: ToolPackage, onProgress: (progress: number) => void, signal: AbortSignal): Promise<void> {
    const target = join(this.folder, item.id, item.version);
    const file = join(this.folder, `${item.id}-${item.version}.download`);
    const partial = join(this.folder, `${item.id}-${item.version}.partial`);
    await mkdir(join(this.folder, item.id), { recursive: true });
    try {
      await rm(partial, RETRIES);
      await this.download(item, file, onProgress, signal);
      await mkdir(partial);
      await unpack(file, partial);
      signal.throwIfAborted();
      if (!this.check(partial, item)) throw new Error('O pacote não é o da ferramenta pedida.');
      await rm(target, RETRIES);
      await rename(partial, target);
    } finally {
      await Promise.allSettled([rm(file, RETRIES), rm(partial, RETRIES)]);
    }
  }

  async uninstall(id: string): Promise<void> {
    await rm(join(this.folder, id), RETRIES);
  }

  /** Removes what an update or an interruption left behind. Not what is still in use, which Windows refuses to remove. */
  async tidy(isBusy: (id: string) => boolean, isArriving: (name: string) => boolean = () => false): Promise<void> {
    for (const entry of await readdir(this.folder, { withFileTypes: true }).catch(() => [])) {
      if (/\.(download|partial)$/.test(entry.name) && !isArriving(entry.name)) await rm(join(this.folder, entry.name), { recursive: true, force: true }).catch(() => {});
      if (!entry.isDirectory() || isBusy(entry.name)) continue;
      const current = await this.find(entry.name);
      const old = (await this.versions(entry.name)).filter((item) => current && compareVersions(item, current.version) < 0);
      for (const item of old) await rm(join(this.folder, entry.name, item), { recursive: true, force: true }).catch(() => {});
    }
  }

  private async versions(id: string): Promise<string[]> {
    const names = await readdir(join(this.folder, id)).catch(() => []);
    return names.filter((name) => version.safeParse(name).success);
  }

  private check(path: string, expected: Pick<ToolManifest, 'id' | 'version'>): boolean {
    try {
      const found = manifest.parse(JSON.parse(readFileSync(join(path, 'manifest.json'), 'utf8')));
      return found.id === expected.id && found.version === expected.version && found.runtime === RUNTIME && existsSync(join(path, 'main', 'index.js'));
    } catch {
      return false;
    }
  }

  private async download({ url, size, sha256 }: ToolPackage, file: string, onProgress: (progress: number) => void, signal: AbortSignal): Promise<void> {
    const response = await fetch(url, { signal });
    if (!response.ok || !response.body) throw new Error(`O servidor respondeu ${response.status}.`);
    const hash = createHash('sha256');
    let received = 0;
    const measure = new Transform({
      transform(chunk: Buffer, _, done) {
        received += chunk.length;
        hash.update(chunk);
        onProgress(Math.min(1, received / size));
        done(received > size ? new Error('O arquivo é maior do que deveria.') : null, chunk);
      },
    });
    await pipeline(Readable.fromWeb(response.body as Parameters<typeof Readable.fromWeb>[0]), measure, createWriteStream(file), { signal });
    if (received !== size || hash.digest('hex') !== sha256) throw new Error('O download não chegou inteiro. Tente de novo.');
  }
}
