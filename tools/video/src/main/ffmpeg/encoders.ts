import type { Quality, VideoCodec } from '@tool/shared/convert';
import type { Ffmpeg } from './run';

/** The graphics cards that can do it, the best result first. */
const CARDS = { nvenc: 'NVIDIA', qsv: 'Intel', amf: 'AMD' } as const;
type Card = keyof typeof CARDS;

export interface Encoder {
  codec: VideoCodec;
  /** null is the processor. */
  card: Card | null;
}

export const processor = (codec: VideoCodec): Encoder => ({ codec, card: null });

/** The number each encoder calls quality. Lower is better, and they do not mean the same in all of them. */
const LEVELS: Record<string, Record<Quality, number>> = {
  h264: { high: 18, medium: 23, low: 28 },
  h265: { high: 21, medium: 26, low: 31 },
  vp9: { high: 24, medium: 32, low: 40 },
  'h264-card': { high: 20, medium: 26, low: 32 },
  'h265-card': { high: 23, medium: 29, low: 35 },
};

export interface EncodeOptions {
  quality: Quality;
  /** Bits per second, in place of the quality. Only for the processor. */
  bitrate?: number;
  /** Of two. Only with `bitrate`. */
  pass?: 1 | 2;
}

/** How to encode the picture, for every place that does it. */
export function encodeArgs({ codec, card }: Encoder, { quality, bitrate, pass }: EncodeOptions): string[] {
  if (card) {
    const level = String(LEVELS[`${codec}-card`]![quality]);
    const name = `${codec === 'h265' ? 'hevc' : codec}_${card}`;
    const own = {
      nvenc: ['-preset', 'p5', '-rc', 'vbr', '-cq', level, '-b:v', '0', '-pix_fmt', 'yuv420p'],
      qsv: ['-preset', 'medium', '-global_quality', level, '-pix_fmt', 'nv12'],
      amf: ['-quality', 'balanced', '-rc', 'cqp', '-qp_i', level, '-qp_p', level, '-pix_fmt', 'nv12'],
    }[card];
    return ['-c:v', name, ...own];
  }
  const level = ['-crf', String(LEVELS[codec]![quality])];
  const target = bitrate ? ['-b:v', String(Math.round(bitrate))] : null;
  const passes = pass ? ['-pass', String(pass), '-passlogfile', 'passagem'] : [];
  if (codec === 'h264') return ['-c:v', 'libx264', '-preset', 'medium', ...(target ?? level), ...passes, '-pix_fmt', 'yuv420p'];
  if (codec === 'h265') {
    // Its two passes have their own way of being asked for.
    const params = `log-level=error${pass ? `:pass=${pass}:stats=passagem.log` : ''}`;
    return ['-c:v', 'libx265', '-preset', 'medium', ...(target ?? level), '-x265-params', params, '-pix_fmt', 'yuv420p'];
  }
  return ['-c:v', 'libvpx-vp9', ...(target ?? [...level, '-b:v', '0']), '-deadline', 'good', '-cpu-used', '4', '-row-mt', '1', ...passes, '-pix_fmt', 'yuv420p'];
}

/** Finds which cards work, by using each for a moment. Having the driver is not enough. */
export class Encoders {
  private readonly tried = new Map<VideoCodec, Promise<Card | null>>();

  constructor(
    private readonly ffmpeg: Ffmpeg,
    private readonly cards: Card[] = ['nvenc', 'qsv', 'amf'],
  ) {}

  async best(codec: VideoCodec, hardware: boolean): Promise<Encoder> {
    if (!hardware || codec === 'vp9') return processor(codec);
    let found = this.tried.get(codec);
    if (!found) this.tried.set(codec, (found = this.find(codec)));
    return { codec, card: await found };
  }

  /** Who made the card that is used for H.264. */
  async name(): Promise<string | null> {
    const { card } = await this.best('h264', true);
    return card && CARDS[card];
  }

  private async find(codec: VideoCodec): Promise<Card | null> {
    for (const card of this.cards) {
      const works = await this.ffmpeg.run(['-f', 'lavfi', '-i', 'color=size=320x240:rate=30:duration=0.2', ...encodeArgs({ codec, card }, { quality: 'medium' }), '-f', 'null', '-']).then(
        () => true,
        () => false,
      );
      if (works) return card;
    }
    return null;
  }
}
