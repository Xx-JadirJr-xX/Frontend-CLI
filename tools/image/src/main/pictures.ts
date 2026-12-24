import { randomUUID } from 'node:crypto';
import { readdir, stat } from 'node:fs/promises';
import { basename, dirname, extname, isAbsolute, join, relative } from 'node:path';
import { pathKey } from '@platform/main/path-key';
import type { Added, Picture } from '@tool/shared/ipc';

export const EXTENSIONS = ['png', 'jpg', 'jpeg', 'jfif', 'webp', 'gif', 'avif', 'bmp', 'dib', 'tif', 'tiff', 'svg', 'ico'];
const known = new Set(EXTENSIONS.map((extension) => `.${extension}`));

/** More than this and the list stops being useful, before anything becomes slow. */
export const MAX_PICTURES = 5000;

export interface PictureFile extends Picture {
  path: string;
}

/**
 * The files the user chose, by dialog or by dropping them. The interface only knows
 * ids, so it cannot make the tool read or replace a file nobody chose.
 */
export class Pictures {
  private readonly files = new Map<string, PictureFile>();
  private readonly byPath = new Map<string, string>();

  /** Folders bring everything inside them that looks like a picture. */
  async add(paths: string[]): Promise<Added> {
    const added: Picture[] = [];
    /** A folder and one inside it bring the same files. */
    const seen = new Set<string>();
    let repeated = 0;
    let full = false;
    const missing: string[] = [];
    const take = async (path: string, folder: string) => {
      const key = pathKey(path);
      if (seen.has(key)) return;
      seen.add(key);
      const before = this.files.get(this.byPath.get(key) ?? '');
      if (before) {
        const { path: _, ...picture } = before;
        added.push(picture);
        repeated += 1;
      } else if (this.files.size >= MAX_PICTURES) full = true;
      else {
        const info = await stat(path).catch(() => null);
        if (!info?.isFile()) return;
        const picture: Picture = { id: randomUUID(), name: basename(path), folder, size: info.size };
        this.files.set(picture.id, { ...picture, path });
        this.byPath.set(key, picture.id);
        added.push(picture);
      }
    };
    if (!paths.every((path) => isAbsolute(path))) throw new Error('Arquivo inválido.');
    for (const path of paths) {
      const info = await stat(path).catch(() => null);
      // The others are still worth adding.
      if (!info) missing.push(basename(path));
      else if (!info.isDirectory()) await take(path, '');
      // The name of the folder itself goes along, so two of them do not mix.
      else for await (const file of picturesIn(path)) {
        if (full) break;
        await take(file, relative(dirname(path), dirname(file)));
      }
    }
    return { pictures: added, repeated, full, missing };
  }

  get(id: string): PictureFile {
    const file = this.files.get(id);
    if (!file) throw new Error('Esta imagem não está mais na lista. Adicione-a de novo.');
    return file;
  }

  remove(ids: string[]): void {
    for (const id of ids) {
      const file = this.files.get(id);
      if (!file) continue;
      this.files.delete(id);
      this.byPath.delete(pathKey(file.path));
    }
  }
}

async function* picturesIn(folder: string): AsyncGenerator<string> {
  const entries = await readdir(folder, { withFileTypes: true }).catch(() => []);
  entries.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR', { numeric: true }));
  for (const entry of entries) if (entry.isFile() && known.has(extname(entry.name).toLowerCase())) yield join(folder, entry.name);
  // Links could go around in circles, and are neither one nor the other.
  for (const entry of entries) if (entry.isDirectory()) yield* picturesIn(join(folder, entry.name));
}
