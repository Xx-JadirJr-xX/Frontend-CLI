import { copyFile, mkdir, readdir, stat } from 'node:fs/promises';
import { dirname, extname, join } from 'node:path';

export const LIMITS = { bytes: 500_000_000, files: 5000 };

/** What a page is made of, and how each is served. Anything else stays out of the copy. */
export const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.jsx': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.avif': 'image/avif',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
};

export const isPage = (path: string) => /\.html?$/i.test(path);
export const isImage = (path: string) => /\.(png|jpe?g|webp)$/i.test(path);
/** An upload of the canvas has no extension: it is `_blob/` and an id. */
export const isKept = (path: string) => extname(path).toLowerCase() in TYPES || /(^|\/)_blob\/[\w-]+$/.test(path);

const RESERVED = /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i;

/** Windows gives some names another meaning: a colon opens a hidden stream, and `nul.png` is a device. */
export function isSafePath(path: string): boolean {
  return path.split(/[\\/]/).every((part) => part !== '' && part !== '..' && !/[:*?"<>|\u0000-\u001f]|[. ]$/.test(part) && !RESERVED.test(part));
}

const SKIPPED_FOLDERS = new Set(['node_modules', '__MACOSX']);

/** The files of a page in a folder, with `/` between the parts, in order. */
export async function listFiles(folder: string): Promise<string[]> {
  const found: string[] = [];
  const visit = async (inside: string) => {
    for (const entry of await readdir(join(folder, inside), { withFileTypes: true })) {
      const path = inside ? `${inside}/${entry.name}` : entry.name;
      // A link could lead anywhere, so it is not followed.
      if (entry.isDirectory()) {
        if (!SKIPPED_FOLDERS.has(entry.name) && !entry.name.startsWith('.')) await visit(path);
      } else if (entry.isFile() && isKept(path)) found.push(path);
      if (found.length > LIMITS.files) throw new Error('Há arquivos demais nesta pasta. Escolha só a do protótipo.');
    }
  };
  await visit('');
  return found.sort();
}

export async function copyFolder(from: string, to: string): Promise<void> {
  let total = 0;
  for (const path of await listFiles(from)) {
    total += (await stat(join(from, path))).size;
    if (total > LIMITS.bytes) throw new Error('A pasta é grande demais para um protótipo.');
    await mkdir(dirname(join(to, path)), { recursive: true });
    await copyFile(join(from, path), join(to, path));
  }
}
