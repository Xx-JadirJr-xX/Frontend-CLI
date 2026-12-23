import { randomUUID } from 'node:crypto';
import { mkdir, open, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

const REASONS: Record<string, string> = {
  ENOSPC: 'O disco está cheio.',
  EACCES: 'O Windows não deixou gravar nesta pasta.',
  EPERM: 'O Windows não deixou gravar nesta pasta.',
  EROFS: 'O Windows não deixou gravar nesta pasta.',
  EBUSY: 'Outro programa está usando o arquivo.',
  ENOENT: 'A pasta de destino não existe mais.',
};

const codeOf = (error: unknown) => (error instanceof Error && 'code' in error ? String(error.code) : '');
const explain = (error: unknown) => new Error(REASONS[codeOf(error)] ?? 'Não foi possível gravar o arquivo.');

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

/** Takes the place of the file only when the new one is complete. For where the user said it may. */
export async function replaceFile(path: string, data: Uint8Array | string): Promise<void> {
  const draft = join(dirname(path), `.${randomUUID()}.tmp`);
  try {
    await writeFile(draft, data);
    await rename(draft, path);
  } catch (error) {
    await rm(draft, { force: true }).catch(() => {});
    throw explain(error);
  }
}
