import { createWriteStream } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { dirname, resolve, sep } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { openPromise } from 'yauzl';

/** Far beyond any tool. Stops a package made to fill the disk. */
const MAX_TOTAL = 4_000_000_000;

/** Extracts a package into an empty folder. Nothing in it can end up outside. */
export async function unpack(file: string, folder: string): Promise<void> {
  const zip = await openPromise(file, { strictFileNames: true });
  const root = resolve(folder);
  let total = 0;
  try {
    for await (const entry of zip.eachEntry()) {
      const target = resolve(root, entry.fileName);
      if (!target.startsWith(root + sep)) throw new Error('O pacote tem um arquivo fora do lugar.');
      if (entry.fileName.endsWith('/')) continue;
      total += entry.uncompressedSize;
      if (total > MAX_TOTAL) throw new Error('O pacote é grande demais.');
      await mkdir(dirname(target), { recursive: true });
      await pipeline(await zip.openReadStreamPromise(entry), createWriteStream(target, { flags: 'wx' }));
    }
  } finally {
    zip.close();
  }
}
