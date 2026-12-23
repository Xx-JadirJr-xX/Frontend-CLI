import { createWriteStream } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { dirname, resolve, sep } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { openPromise } from 'yauzl';
import { isKept, isSafePath, LIMITS } from './files';

/**
 * Extracts a prototype into an empty folder. The file can come from anywhere, so what is not part
 * of a page stays out, and nothing ends up outside the folder. Returns how many were left out.
 */
export async function unpack(file: string, folder: string, limits = LIMITS): Promise<number> {
  const zip = await openPromise(file).catch(() => {
    throw new Error('Este arquivo não é um ZIP, ou está danificado.');
  });
  const root = resolve(folder);
  let [total, count, skipped] = [0, 0, 0];
  try {
    for await (const entry of zip.eachEntry()) {
      if (entry.fileName.endsWith('/')) continue;
      const target = resolve(root, entry.fileName);
      if (!isSafePath(entry.fileName) || !target.startsWith(root + sep)) throw new Error(`O ZIP tem um arquivo fora do lugar: ${entry.fileName.slice(0, 200)}`);
      if (!isKept(entry.fileName)) {
        skipped += 1;
        continue;
      }
      total += entry.uncompressedSize;
      count += 1;
      if (total > limits.bytes || count > limits.files) throw new Error('O ZIP é grande demais para um protótipo.');
      if (entry.isEncrypted()) throw new Error('O ZIP tem senha. Extraia-o e escolha a pasta.');
      await mkdir(dirname(target), { recursive: true });
      // yauzl stops when there is more inside than the entry said.
      await pipeline(await zip.openReadStreamPromise(entry), createWriteStream(target, { flags: 'wx' }));
    }
  } catch (error) {
    // The library tells about bad paths and sizes in English.
    if (error instanceof Error && /relative path|absolute path|invalid characters/.test(error.message)) throw new Error('O ZIP tem um arquivo fora do lugar.', { cause: error });
    if (error instanceof Error && /too many bytes|not enough bytes|EEXIST/.test(error.message)) throw new Error('O ZIP está danificado.', { cause: error });
    throw error;
  } finally {
    zip.close();
  }
  return skipped;
}
