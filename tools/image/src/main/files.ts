import { randomUUID } from 'node:crypto';
import { mkdir, open, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

const REASONS: Record<string, string> = {
  ENOSPC: 'O disco está cheio.',
  EACCES: 'O Windows não deixou mudar esta pasta.',
  EPERM: 'O Windows não deixou mudar esta pasta.',
  EROFS: 'O Windows não deixou mudar esta pasta.',
  EBUSY: 'Outro programa está usando o arquivo.',
  ENOENT: 'A pasta de destino não existe mais.',
};

const codeOf = (error: unknown) => (error instanceof Error && 'code' in error ? String(error.code) : '');
const explain = (error: unknown, otherwise = 'Não foi possível gravar o arquivo.') => new Error(REASONS[codeOf(error)] ?? otherwise);

/** Writes a file that did not exist. When the name is taken, the new one gets a number. Returns where it went. */
export async function writeNew(folder: string, name: string, extension: string, data: Uint8Array): Promise<string> {
  await mkdir(folder, { recursive: true }).catch((error: unknown) => {
    throw explain(error);
  });
  for (let copy = 1; ; copy++) {
    const path = join(folder, `${name}${copy > 1 ? ` (${copy})` : ''}.${extension}`);
    // Fails when the file exists, even if it was created a moment ago.
    const file = await open(path, 'wx').catch((error: unknown) => {
      if (codeOf(error) === 'EEXIST') return null;
      throw explain(error);
    });
    if (!file) continue;
    try {
      await file.writeFile(data);
      await file.close();
      return path;
    } catch (error) {
      // Half a picture is worse than none.
      await file.close().catch(() => {});
      await rm(path, { force: true }).catch(() => {});
      throw explain(error);
    }
  }
}

const BUSY = new Set(['EBUSY', 'EPERM', 'EACCES']);

/** An antivirus holds a new file for a moment. */
async function patiently(action: () => Promise<void>): Promise<void> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await action();
    } catch (error) {
      if (attempt === 5 || !BUSY.has(codeOf(error))) throw error;
      await new Promise((resolve) => setTimeout(resolve, attempt * 40));
    }
  }
}

/** A file, or a folder with everything in it. */
export async function remove(path: string): Promise<void> {
  await patiently(() => rm(path, { recursive: true, force: true })).catch((error: unknown) => {
    throw explain(error, 'Não foi possível apagar.');
  });
}

/** Takes the place of the file only when the new one is complete. For where the user said it may. */
export async function replaceFile(path: string, data: Uint8Array | string): Promise<void> {
  const draft = join(dirname(path), `.${randomUUID()}.tmp`);
  try {
    await writeFile(draft, data);
    await patiently(() => rename(draft, path));
  } catch (error) {
    await rm(draft, { force: true }).catch(() => {});
    throw explain(error);
  }
}
