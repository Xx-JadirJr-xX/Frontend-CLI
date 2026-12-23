import { readFile } from 'node:fs/promises';
import { join, posix } from 'node:path';
import { z } from 'zod';
import type { Board, Reference, Size } from '@tool/shared/model';
import { isImage, isPage, listFiles } from './files';

export type Reading = Pick<Reference, 'kind' | 'boards' | 'notes'>;

/** For a page that does not say its size. */
export const PAGE_SIZE: Size = { width: 1440, height: 900 };

const side = z.number().min(40).max(20_000);
const board = z.object({ x: z.number().catch(0), y: z.number().catch(0), w: side, h: side, title: z.string().max(300).optional().catch(undefined), page: z.string().optional().catch(undefined), expand: z.string().optional().catch(undefined) });
const canvas = z.object({
  boards: z.record(z.string(), z.unknown()),
  pages: z.array(z.object({ id: z.string(), name: z.string() })).catch([]),
});

const plural = (count: number, one: string, many: string) => (count === 1 ? `1 ${one}` : `${count} ${many}`);
const nameOf = (path: string) => posix.basename(path).replace(/(\.dc)?\.[^.]+$/i, '');

/** Widths that screens really have. An image twice as wide as one of them was exported at double size. */
const COMMON_WIDTHS = new Set([320, 360, 375, 390, 393, 402, 412, 414, 428, 430, 440, 744, 768, 800, 810, 820, 834, 1024, 1280, 1366, 1440, 1512, 1536, 1600, 1680, 1728, 1920]);

export function guessScale(width: number): number {
  if (COMMON_WIDTHS.has(width)) return 1;
  return [2, 3].find((scale) => COMMON_WIDTHS.has(width / scale)) ?? 1;
}

/** The size in the header of a PNG, JPEG or WebP. null when it is none of them. */
export function imageSize(data: Buffer): Size | null {
  if (data.length > 24 && data.readUInt32BE(0) === 0x89504e47) return { width: data.readUInt32BE(16), height: data.readUInt32BE(20) };
  if (data.length > 30 && data.toString('latin1', 0, 4) === 'RIFF' && data.toString('latin1', 8, 12) === 'WEBP') {
    const format = data.toString('latin1', 12, 16);
    if (format === 'VP8X') return { width: data.readUIntLE(24, 3) + 1, height: data.readUIntLE(27, 3) + 1 };
    if (format === 'VP8L') return { width: (data.readUInt32LE(21) & 0x3fff) + 1, height: ((data.readUInt32LE(21) >> 14) & 0x3fff) + 1 };
    if (format === 'VP8 ') return { width: data.readUInt16LE(26) & 0x3fff, height: data.readUInt16LE(28) & 0x3fff };
  }
  if (data.length > 4 && data.readUInt16BE(0) === 0xffd8) {
    for (let at = 2; at + 9 < data.length; ) {
      if (data[at] !== 0xff) return null;
      const marker = data[at + 1]!;
      // The start of a frame, in any of its kinds. The others in this range are tables.
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) return { width: data.readUInt16BE(at + 7), height: data.readUInt16BE(at + 5) };
      at += 2 + data.readUInt16BE(at + 2);
    }
  }
  return null;
}

/** `$preview` of a component of the canvas, which is the size of its frame. */
export function previewSize(html: string): Size | null {
  const props = /\sdata-props='([^']*)'/.exec(html)?.[1] ?? /\sdata-props="([^"]*)"/.exec(html)?.[1];
  if (!props) return null;
  try {
    const { $preview } = JSON.parse(props.replaceAll('&quot;', '"').replaceAll('&#39;', "'").replaceAll('&amp;', '&')) as { $preview?: unknown };
    return z.object({ width: side, height: side }).parse($preview);
  } catch {
    return null;
  }
}

const isComponent = (html: string) => /<x-dc[\s>]/i.test(html);
const titleOf = (html: string) => /<title[^>]*>([^<]{1,200})</i.exec(html)?.[1]?.trim().replaceAll('&amp;', '&') || null;

/** What there is in a folder that holds only the prototype. Everything is told by the content, because what an export looks like is not documented. */
export async function readReference(folder: string): Promise<Reading> {
  const files = await listFiles(folder);
  const text = (path: string) => readFile(join(folder, path), 'utf8');
  const notes: string[] = [];

  const index = await findCanvas(files, text);
  const pages = new Map<string, string>();
  for (const path of files.filter(isPage)) pages.set(path, await text(path));
  const components = [...pages].filter(([, html]) => isComponent(html)).map(([path]) => path);

  if (index || components.length) {
    const boards = index ? canvasBoards(index, pages, notes) : [];
    const known = new Set(boards.map(({ id }) => id));
    // The canvas shows every component, listed or not, but not those of an installed design system.
    const loose = components.filter((path) => !known.has(path) && !/(^|\/)ds\//.test(path));
    for (const path of loose) {
      const size = previewSize(pages.get(path)!);
      boards.push({ id: path, title: titleOf(pages.get(path)!) ?? nameOf(path), page: null, kind: 'page', scrolls: !size, scale: 1, ...(size ?? PAGE_SIZE) });
    }
    if (!index) notes.push('O índice do canvas (canvas.json) não veio junto. Os tamanhos foram lidos de cada tela.');
    else if (loose.length) notes.push(`${plural(loose.length, 'tela não estava', 'telas não estavam')} no índice do canvas e ${loose.length === 1 ? 'foi incluída' : 'foram incluídas'} no fim.`);
    const others = pages.size - components.length;
    if (others > 0) notes.push(`${plural(others, 'página comum ficou', 'páginas comuns ficaram')} de fora, porque o pacote é um canvas.`);
    if (!boards.length) throw new Error('O canvas não tem nenhuma tela.');
    return { kind: 'canvas', boards, notes };
  }

  if (pages.size) {
    const boards = [...pages].map(([path, html]): Board => ({ id: path, title: titleOf(html) ?? nameOf(path), page: null, kind: 'page', scrolls: true, scale: 1, ...PAGE_SIZE }));
    return { kind: 'html', boards, notes };
  }

  const boards: Board[] = [];
  for (const path of files.filter(isImage)) {
    const size = imageSize(await readFile(join(folder, path)));
    if (!size?.width || !size.height) {
      notes.push(`${path} não é uma imagem que dê para ler.`);
      continue;
    }
    const scale = guessScale(size.width);
    boards.push({ id: path, title: nameOf(path), page: null, kind: 'image', scrolls: false, scale, width: Math.round(size.width / scale), height: Math.round(size.height / scale) });
  }
  if (boards.length) {
    if (boards.some(({ scale }) => scale > 1)) notes.push('Imagens com o dobro ou o triplo de uma largura comum foram lidas como exportadas em tamanho maior. Se não for o caso, mude a escala.');
    return { kind: 'images', boards, notes };
  }
  throw new Error(`Não encontrei telas aqui. Procuro um canvas do Claude Design, páginas em HTML ou imagens PNG, JPEG e WebP${files.length ? `, e só achei: ${files.slice(0, 5).join(', ')}` : ''}.`);
}

interface Index {
  /** The folder the paths of the boards start from. */
  base: string;
  data: z.infer<typeof canvas>;
}

/** By what it says and not only by its name, with `canvas.json` first. */
async function findCanvas(files: string[], text: (path: string) => Promise<string>): Promise<Index | null> {
  const candidates = files.filter((path) => path.toLowerCase().endsWith('.json')).sort((a, b) => Number(/(^|\/)canvas\.json$/i.test(b)) - Number(/(^|\/)canvas\.json$/i.test(a)));
  for (const path of candidates) {
    try {
      const data = canvas.parse(JSON.parse(await text(path)));
      return { base: posix.dirname(path), data };
    } catch {
      // Some other file of the prototype.
    }
  }
  return null;
}

function canvasBoards({ base, data }: Index, pages: Map<string, string>, notes: string[]): Board[] {
  const placed: { board: Board; page: number; x: number; y: number }[] = [];
  const names = new Map(data.pages.map(({ id, name }, index) => [id, { name, index }]));
  for (const [key, value] of Object.entries(data.boards)) {
    // `normalize` and not `join` with the folder: what leaves the prototype is simply not one of its pages.
    const id = posix.normalize(posix.join(base, key));
    const html = pages.get(id);
    if (html === undefined) {
      notes.push(`A tela ${key} está no índice, mas o arquivo dela não veio.`);
      continue;
    }
    const read = board.safeParse(value);
    const { w, h, x, y, title, page, expand } = read.success ? read.data : { w: 0, h: 0, x: 0, y: 0, title: undefined, page: undefined, expand: undefined };
    const size = read.success ? { width: w, height: h } : previewSize(html) ?? PAGE_SIZE;
    if (!read.success) notes.push(`O índice não diz o tamanho da tela ${key}.`);
    const at = page === undefined ? undefined : names.get(page);
    placed.push({ board: { id, title: title || titleOf(html) || nameOf(id), page: at?.name ?? data.pages[0]?.name ?? null, kind: 'page', scrolls: expand === 'fill', scale: 1, ...size }, page: at?.index ?? 0, x, y });
  }
  // As someone reads it: page by page, row by row. `order` in the file is only which one is on top.
  return placed.sort((a, b) => a.page - b.page || a.y - b.y || a.x - b.x).map(({ board }) => board);
}
