import { gunzipSync } from 'node:zlib';
import { describeRemoved, readSvg, type SafeSvg } from '@tool/shared/svg/read';
import { takeTitle } from '@tool/shared/svg/compose';
import { writeDrawing } from '@tool/shared/svg/write';
import { MAX_LENGTH } from '@tool/shared/svg/xml';

/** The text of a file, in the alphabet it says it uses. `.svgz` is the same thing compressed. */
export function decodeSvg(data: Uint8Array): string {
  let bytes = data;
  if (bytes[0] === 0x1f && bytes[1] === 0x8b) {
    try {
      // A small file can grow without end.
      bytes = gunzipSync(bytes, { maxOutputLength: MAX_LENGTH * 4 });
    } catch {
      throw new Error('O arquivo comprimido está com defeito ou é grande demais.');
    }
  }
  const mark = bytes[0] === 0xff && bytes[1] === 0xfe ? 'utf-16le' : bytes[0] === 0xfe && bytes[1] === 0xff ? 'utf-16be' : null;
  const declared = /^[^>]*encoding=["']([\w.-]+)["']/.exec(Buffer.from(bytes.subarray(0, 200)).toString('latin1'))?.[1];
  try {
    return new TextDecoder(mark ?? declared ?? 'utf-8').decode(bytes);
  } catch {
    return new TextDecoder().decode(bytes);
  }
}

export function importSvg(name: string, data: Uint8Array): { name: string; svg: string; removed: SafeSvg['removed'] } {
  const { root, removed } = readSvg(decodeSvg(data));
  const { title, root: drawing } = takeTitle(root);
  if (!drawing.children.length) throw new Error(describeRemoved(removed) ? 'Não sobrou nada para mostrar depois de tirar o que não é permitido.' : 'O desenho está vazio.');
  const file = name.replace(/\.svgz?$/i, '').trim();
  return { name: (file || title || 'Desenho importado').slice(0, 80).trim(), svg: writeDrawing(drawing), removed };
}
