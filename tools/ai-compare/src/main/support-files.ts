import { existsSync } from 'node:fs';
import { copyFile, mkdir, readdir, readFile, rm, stat } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { Attachments, imageFormat } from '@platform/main/attachments';
import type { Attachment } from '@platform/shared/session';

/** Every participant gets a copy, so one that is too large would be copied many times. */
const MAX_FILE = 20_000_000;

/**
 * What goes along with a request. Files are copied too, not only images: asking again or judging
 * later has to use what the first answers were based on, whatever happened to the original.
 */
export class SupportFiles {
  private readonly images: Attachments;
  private readonly known = new Map<string, Attachment>();

  constructor(
    private readonly folder: string,
    shrink?: (data: Buffer, tooHeavy: boolean) => Buffer | null,
  ) {
    this.images = new Attachments(folder, shrink);
  }

  async addImage(name: string, data: Buffer): Promise<Attachment> {
    return this.remember(await this.images.addImage(name, data));
  }

  async addFile(path: string): Promise<Attachment> {
    const added = await this.images.addFile(path);
    if (added.kind === 'image') return this.remember(added);
    const info = await stat(path);
    if (!info.isFile()) throw new Error(`"${added.name}" é uma pasta. Escolha os arquivos dela.`);
    if (info.size > MAX_FILE) throw new Error(`"${added.name}" passa de ${MAX_FILE / 1_000_000} MB.`);
    const copy = join(this.folder, added.id, added.name);
    await mkdir(dirname(copy), { recursive: true });
    await copyFile(path, copy);
    return this.remember({ ...added, path: copy });
  }

  /** Those kept from before that are still there. The interface can ask for them again by their ids. */
  restore(attachments: Attachment[]): Attachment[] {
    return attachments.filter(({ path }) => existsSync(path)).map((attachment) => this.remember(attachment));
  }

  get(ids: string[]): Attachment[] {
    return ids.map((id) => {
      const attachment = this.known.get(id);
      if (!attachment || !existsSync(attachment.path)) throw new Error('Um dos anexos não está mais disponível. Adicione-o de novo.');
      return attachment;
    });
  }

  /** Like `get`, without a complaint about those that are gone. */
  available(ids: string[]): Attachment[] {
    return ids.flatMap((id) => this.known.get(id) ?? []);
  }

  async preview(id: string): Promise<string | null> {
    const attachment = this.known.get(id);
    if (attachment?.kind !== 'image') return null;
    const data = await readFile(attachment.path).catch(() => null);
    const format = data && imageFormat(data);
    return data && format ? `data:${format.type};base64,${data.toString('base64')}` : null;
  }

  /** Those of a comparison that was deleted, unless something else uses them. */
  async remove(attachments: Attachment[], inUse: Set<string>): Promise<void> {
    for (const { id, kind, path } of attachments) {
      if (inUse.has(path)) continue;
      this.known.delete(id);
      await rm(kind === 'image' ? path : dirname(path), { recursive: true, force: true });
    }
  }

  /** What was added and never used. Only before the interface has anything of its own. */
  async clean(inUse: Set<string>): Promise<void> {
    const kept = new Set([...inUse].flatMap((path) => [path, dirname(path)]));
    for (const name of await readdir(this.folder).catch(() => [])) {
      const path = join(this.folder, name);
      if (!kept.has(path)) await rm(path, { recursive: true, force: true });
    }
  }

  private remember(attachment: Attachment): Attachment {
    this.known.set(attachment.id, attachment);
    return attachment;
  }
}

/**
 * Leaves in a folder only copies of the files that go with the request, and tells where they are.
 * The folder itself stays: on Windows it cannot be removed while a CLI is still leaving it.
 */
export async function prepareFolder(folder: string, attachments: Attachment[]): Promise<Attachment[]> {
  await mkdir(folder, { recursive: true });
  for (const name of await readdir(folder)) await rm(join(folder, name), { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  const names = new Set<string>();
  const placed: Attachment[] = [];
  for (const attachment of attachments) {
    if (attachment.kind === 'image') {
      placed.push(attachment);
      continue;
    }
    let name = attachment.name;
    for (let count = 2; names.has(name.toLowerCase()); count += 1) name = `${count}-${attachment.name}`;
    names.add(name.toLowerCase());
    const path = join(folder, name);
    await copyFile(attachment.path, path);
    placed.push({ ...attachment, path });
  }
  return placed;
}
