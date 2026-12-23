import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import type { PngOptions, ReactFile } from '@tool/shared/ipc';
import { ICON_SETS, iconFiles, type IconOptions, type IconSetId } from '@tool/shared/icon-sets';
import { composeIcon, fit, type IconLook } from '@tool/shared/svg/compose';
import { componentName, toReact } from '@tool/shared/svg/react';
import { readSvg, type SvgElement } from '@tool/shared/svg/read';
import { toDrawing, writeSvg } from '@tool/shared/svg/write';
import { encodeIco } from './draw/ico';
import { encodePng } from './draw/png';
import type { Draw } from './draw/window';

export const MAX_SIDE = 4096;

/** A name that Windows takes, whatever the drawing is called. */
export function fileName(name: string): string {
  const safe = name
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[. ]+$/, '')
    .slice(0, 60);
  return !safe || /^(?:con|prn|aux|nul|com\d|lpt\d)(?:\.|$)/i.test(safe) ? `desenho ${safe}`.trim() : safe;
}

export const reactFileName = ({ name, typescript }: ReactFile) => `${componentName(name)}.${typescript ? 'tsx' : 'jsx'}`;

export async function pngOf(root: SvgElement, { width, background, ink }: PngOptions, draw: Draw): Promise<Buffer> {
  const size = fit(root, width);
  if (size.height > MAX_SIDE) throw new Error(`Com essa largura, a altura passaria de ${MAX_SIDE} pixels.`);
  const plate: SvgElement[] = background ? [{ name: 'rect', attributes: { width: String(size.width), height: String(size.height), fill: background }, children: [] }] : [];
  const drawing: SvgElement = { ...root, attributes: { ...root.attributes, x: '0', y: '0', width: String(size.width), height: String(size.height), color: ink } };
  const page = writeSvg({ name: 'svg', attributes: { viewBox: `0 0 ${size.width} ${size.height}`, width: String(size.width), height: String(size.height) }, children: [...plate, drawing] });
  return encodePng(await draw(page, size.width, size.height), { opaque: background !== null });
}

/** Creates `name` in `parent`, or `name (2)` when there already is one. Never writes in a folder that was there. */
export async function newFolder(parent: string, name: string): Promise<string> {
  for (let attempt = 1; attempt < 1000; attempt += 1) {
    const folder = join(parent, attempt === 1 ? name : `${name} (${attempt})`);
    try {
      await mkdir(folder);
      return folder;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
    }
  }
  throw new Error('Há pastas demais com esse nome.');
}

/** Draws all before writing any, so what goes wrong on the way leaves nothing half done. */
export async function writeIcons(parent: string, name: string, root: SvgElement, sets: IconSetId[], options: IconOptions, draw: Draw): Promise<string> {
  const files: { path: string; content: Buffer | string }[] = [];
  const picture = (look: IconLook, size: number) => draw(composeIcon(root, size, look), size, size);
  for (const set of sets) {
    for (const file of iconFiles(set, options)) {
      const path = sets.length > 1 ? `${ICON_SETS[set].name}/${file.path}` : file.path;
      if (file.kind === 'text') files.push({ path, content: file.text });
      else if (file.kind === 'svg') files.push({ path, content: composeIcon(root, 512, file.look) });
      else if (file.kind === 'png') files.push({ path, content: encodePng(await picture(file.look, file.size), { opaque: file.opaque ?? false }) });
      else {
        const pictures = [];
        for (const size of file.sizes) pictures.push(await picture(file.look, size));
        files.push({ path, content: encodeIco(pictures) });
      }
    }
  }
  const folder = await newFolder(parent, `${fileName(name)} - ícones`);
  for (const { path, content } of files) {
    const target = join(folder, path);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, content, { flag: 'wx' });
  }
  return folder;
}

export const svgOf = (svg: string) => toDrawing(svg).svg;
export const reactOf = (svg: string, file: ReactFile) => toReact(readSvg(svg).root, file);
