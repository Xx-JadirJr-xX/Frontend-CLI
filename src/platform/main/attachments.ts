import { randomUUID } from 'node:crypto';
import { mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { basename, isAbsolute, join } from 'node:path';
import type { Attachment } from '@platform/shared/session';

/** The formats both CLIs accept, recognised by how the file begins and not by its name. */
const FORMATS = [
  { type: 'image/png', extension: 'png', matches: (data: Buffer) => data.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
  { type: 'image/jpeg', extension: 'jpg', matches: (data: Buffer) => data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff },
  { type: 'image/gif', extension: 'gif', matches: (data: Buffer) => data.subarray(0, 4).toString('latin1') === 'GIF8' },
  { type: 'image/webp', extension: 'webp', matches: (data: Buffer) => data.subarray(0, 4).toString('latin1') === 'RIFF' && data.subarray(8, 12).toString('latin1') === 'WEBP' },
] as const;

export type ImageType = (typeof FORMATS)[number]['type'];

export const imageFormat = (data: Buffer) => FORMATS.find(({ matches }) => matches(data)) ?? null;

/** What is worth trying to reduce. Beyond this, reading it could take all the memory. */
export const MAX_INPUT = 50_000_000;

/** The strictest service behind Claude, Amazon Bedrock, takes 5 MB in base64, which is a third longer. */
const MAX_IMAGE = 3_700_000;
const KEPT_FOR = 30 * 24 * 60 * 60 * 1000;

/**
 * Files the user added to a message. Images are copied, because a screenshot from the
 * clipboard has no file and another one may be gone by the time the agent looks. The
 * interface only knows ids, so it cannot make the app read a file nobody chose.
 */
export class Attachments {
  private readonly known = new Map<string, Attachment>();

  constructor(
    private readonly folder: string,
    /** Makes an image smaller, when it is too heavy or has too many pixels for Claude. null when it stays as it is. */
    private readonly shrink: (data: Buffer, tooHeavy: boolean) => Buffer | null = () => null,
  ) {}

  async addImage(name: string, data: Buffer): Promise<Attachment> {
    let content = data;
    if (!imageFormat(content)) throw new Error(`"${name}" não é uma imagem PNG, JPEG, GIF ou WebP.`);
    content = this.shrink(content, content.length > MAX_IMAGE) ?? content;
    const format = imageFormat(content);
    if (!format || content.length > MAX_IMAGE) throw new Error(`"${name}" é grande demais, mesmo depois de reduzida.`);
    const id = randomUUID();
    await mkdir(this.folder, { recursive: true });
    const path = join(this.folder, `${id}.${format.extension}`);
    await writeFile(path, content);
    return this.remember({ id, name, kind: 'image', path });
  }

  async addFile(path: string): Promise<Attachment> {
    if (!isAbsolute(path)) throw new Error('Arquivo inválido.');
    const info = await stat(path).catch(() => null);
    if (!info) throw new Error(`"${basename(path)}" não existe mais.`);
    if (info.isFile() && /\.(png|jpe?g|gif|webp)$/i.test(path)) {
      if (info.size > MAX_INPUT) throw new Error(`"${basename(path)}" é grande demais.`);
      const data = await readFile(path);
      if (imageFormat(data)) return this.addImage(basename(path), data);
    }
    return this.remember({ id: randomUUID(), name: basename(path), kind: 'file', path });
  }

  get(ids: string[]): Attachment[] {
    return ids.map((id) => {
      const attachment = this.known.get(id);
      if (!attachment) throw new Error('Um dos anexos não está mais disponível. Adicione-o de novo.');
      return attachment;
    });
  }

  /** The picture as a `data:` address, or null when it is gone. */
  async preview(id: string): Promise<string | null> {
    const attachment = this.known.get(id);
    if (attachment?.kind !== 'image') return null;
    const data = await readFile(attachment.path).catch(() => null);
    const format = data && imageFormat(data);
    return data && format ? `data:${format.type};base64,${data.toString('base64')}` : null;
  }

  /** Images of old conversations. The CLIs keep their own copy of what they were sent. */
  async removeOld(now = Date.now()): Promise<void> {
    const names = await readdir(this.folder).catch(() => []);
    await Promise.all(
      names.map(async (name) => {
        const path = join(this.folder, name);
        const info = await stat(path).catch(() => null);
        if (info && now - info.mtimeMs > KEPT_FOR) await rm(path, { force: true });
      }),
    );
  }

  private remember(attachment: Attachment): Attachment {
    this.known.set(attachment.id, attachment);
    return attachment;
  }
}

/** The files as text. Agents open them with their own tools. */
export function withFiles(text: string, attachments: Attachment[]): string {
  const files = attachments.filter(({ kind }) => kind === 'file');
  return files.length ? `${text}\n\nArquivos anexados:\n${files.map(({ path }) => `- ${path}`).join('\n')}`.trim() : text;
}
