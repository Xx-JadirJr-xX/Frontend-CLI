import { basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { clipboard, ClipboardItem } from 'electron';

const PICTURE = 'image/png';
/** What is left by copying a file in Explorer. */
const FILES = 'text/uri-list';

export type Copied = { name: string; path: string } | { name: string; data: Buffer };

/** The first file of a list of addresses. Those of sites are not files. */
export function firstFile(list: string): string | null {
  const address = list.split(/\r?\n/).find((line) => /^file:/i.test(line));
  try {
    return address ? fileURLToPath(address.trim()) : null;
  } catch {
    return null;
  }
}

/** A picture that was copied, or the file that was. null when there is neither. */
export async function readClipboard(): Promise<Copied | null> {
  const items = await clipboard.read();
  const contentOf = async (type: string) => {
    const item = items.find(({ types }) => types.includes(type));
    return item ? Buffer.from(await ((await item.getType(type)) as Blob).arrayBuffer()) : null;
  };
  const picture = await contentOf(PICTURE);
  if (picture?.length) return { name: 'Área de transferência', data: picture };
  const path = firstFile((await contentOf(FILES))?.toString('utf8') ?? '');
  return path ? { name: basename(path), path } : null;
}

export async function writeClipboard(png: Uint8Array<ArrayBuffer>): Promise<void> {
  await clipboard.write([new ClipboardItem({ [PICTURE]: new Blob([png], { type: PICTURE }) })]);
}
