import { createHash, randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readdir, rename, rm, stat, utimes } from 'node:fs/promises';
import { join } from 'node:path';
import { pathKey } from '@platform/main/path-key';
import { fitWithin } from '@tool/shared/convert';
import { mediaUrl, playsAsItIs, type Strip } from '@tool/shared/media';
import { encodeArgs, processor, type Encoder, type Encoders } from '../ffmpeg/encoders';
import { number, TO_SDR } from '../ffmpeg/filters';
import type { Ffmpeg } from '../ffmpeg/run';
import { patiently } from '../files';
import { checkRoom } from '../jobs/disk';
import type { Known, Library } from './library';

/** What the light copies may take together. The ones used longest ago go first. */
const MOST = 5_000_000_000;
const STRIP = { frames: 16, height: 54 };

/** What the editor shows in place of a file: a light copy when it cannot be played, and small pictures of it. */
export class Previews {
  /** Files that say they can be played but were not. */
  private readonly refused = new Set<string>();
  private readonly making = new Map<string, Promise<string>>();
  /** What the open project shows. */
  private readonly used = new Set<string>();
  /** One light copy and one strip at a time: a project can have a hundred videos. */
  private readonly lanes = new Map<string, Promise<unknown>>();

  constructor(
    private readonly folder: string,
    private readonly library: Library,
    private readonly ffmpeg: Ffmpeg,
    private readonly encoders: Encoders,
    private readonly onProgress: (id: string, progress: number) => void,
  ) {}

  /** Removes what goes over the limit. When the tool opens, also the halves that an earlier run left. */
  async tidy(opening: boolean, most = MOST): Promise<void> {
    await mkdir(this.folder, { recursive: true });
    const files = await Promise.all((await readdir(this.folder)).map(async (name) => ({ path: join(this.folder, name), partial: name.startsWith('parcial-'), ...(await stat(join(this.folder, name)).catch(() => ({ size: 0, mtimeMs: 0 }))) })));
    let total = 0;
    for (const { path, partial, size } of files.sort((a, b) => b.mtimeMs - a.mtimeMs)) {
      if (partial) {
        if (opening) await rm(path, { force: true });
        continue;
      }
      total += size;
      if (total > most && !this.used.has(path)) await rm(path, { force: true });
    }
  }

  async release(): Promise<void> {
    this.used.clear();
    await this.tidy(false);
  }

  /** The file behind an address of the page. */
  find(place: string, id: string): string | null {
    if (!this.library.has(id)) return null;
    const file = this.library.get(id);
    return place === 'arquivo' ? file.path : place === 'previa' ? this.pathOf(file, 'mp4') : place === 'tira' ? this.pathOf(file, 'jpg') : null;
  }

  async prepare(id: string, failed: boolean): Promise<string> {
    const file = this.library.get(id);
    if (failed) this.refused.add(id);
    if (playsAsItIs(file.info) && !this.refused.has(id)) return mediaUrl('arquivo', id);
    await this.once(this.pathOf(file, 'mp4'), (target) => this.inLine('mp4', () => this.lightCopy(file, target)));
    return mediaUrl('previa', id);
  }

  async strip(id: string): Promise<Strip> {
    const file = this.library.get(id);
    if (!file.info.video) throw new Error('Este arquivo não tem imagem.');
    await this.once(this.pathOf(file, 'jpg'), (target) => this.inLine('jpg', () => this.pictures(file, target)));
    return { url: mediaUrl('tira', id), frames: STRIP.frames };
  }

  /** A file that changes gets another name here, so an old copy is never shown for it. */
  private pathOf({ path, info }: Known, extension: string): string {
    return join(this.folder, `${createHash('sha256').update(`${pathKey(path)}|${info.size}|${info.duration}`).digest('hex').slice(0, 32)}.${extension}`);
  }

  private inLine(lane: string, work: () => Promise<void>): Promise<void> {
    const turn = (this.lanes.get(lane) ?? Promise.resolve()).then(work);
    this.lanes.set(lane, turn.catch(() => {}));
    return turn;
  }

  private async once(target: string, make: (partial: string) => Promise<void>): Promise<string> {
    this.used.add(target);
    if (existsSync(target)) {
      const now = new Date();
      await utimes(target, now, now).catch(() => {});
      return target;
    }
    let work = this.making.get(target);
    if (!work) {
      const partial = join(this.folder, `parcial-${randomBytes(4).toString('hex')}${target.slice(target.lastIndexOf('.'))}`);
      work = (async () => {
        try {
          await mkdir(this.folder, { recursive: true });
          await make(partial);
          await patiently(() => rename(partial, target));
          void this.tidy(false).catch(console.error);
          return target;
        } finally {
          await rm(partial, { force: true, maxRetries: 5, retryDelay: 100 }).catch(() => {});
          this.making.delete(target);
        }
      })();
      this.making.set(target, work);
    }
    return work;
  }

  private async lightCopy({ id, path, info }: Known, target: string): Promise<void> {
    await checkRoom(this.folder, info.duration * 500_000);
    const onTime = (time: number) => this.onProgress(id, Math.min(1, time / info.duration));
    const run = (encoder: Encoder) => this.ffmpeg.run(lightCopyArgs({ path, info }, encoder, target), { onTime });
    const encoder = await this.encoders.best('h264', true);
    await run(encoder).catch((error: unknown) => {
      if (!encoder.card) throw error;
      return run(processor('h264'));
    });
  }

  private pictures({ path, info }: Known, target: string): Promise<void> {
    return this.ffmpeg.run(stripArgs({ path, info }, target));
  }
}

export function lightCopyArgs({ path, info }: Pick<Known, 'path' | 'info'>, encoder: Encoder, target: string): string[] {
  const { video, audio } = info;
  const size = video && fitWithin(video, 720);
  return [
    ...['-i', path],
    // Whole pictures close to each other make it quick to go to any moment.
    ...(size ? ['-map', '0:V:0', '-vf', [`fps=${number(Math.min(30, video!.fps))}`, `scale=${size.width}:${size.height}`, 'setsar=1', ...(video!.hdr ? [TO_SDR] : [])].join(','), ...encodeArgs(encoder, { quality: 'low' }), '-g', '15', '-bf', '0'] : []),
    ...(audio ? ['-map', '0:a:0', '-af', 'aresample=async=1:first_pts=0', '-c:a', 'aac', '-b:a', '128k', '-ac', '2'] : []),
    ...['-movflags', '+faststart', '-f', 'mp4', target],
  ];
}

/** Pictures from all over the video, side by side. Goes straight to each moment, so a long video takes no longer. */
export function stripArgs({ path, info }: Pick<Known, 'path' | 'info'>, target: string): string[] {
  const { frames, height } = STRIP;
  const width = fitWithin({ width: Math.max(2, (info.video!.width / info.video!.height) * height), height }, null).width;
  const each = Array.from({ length: frames }, (_, index) => index);
  const pictures = each.map((index) => `[${index}:V:0]scale=${width}:${height},setsar=1,format=yuv420p[v${index}]`);
  return [
    ...each.flatMap((index) => ['-threads', '1', '-noaccurate_seek', '-ss', number(((index + 0.3) / frames) * info.duration), '-i', path]),
    ...['-filter_complex', `${pictures.join(';')};${each.map((index) => `[v${index}]`).join('')}hstack=inputs=${frames}[tira]`],
    ...['-map', '[tira]', '-frames:v', '1', '-update', '1', '-q:v', '4', '-f', 'image2', target],
  ];
}
