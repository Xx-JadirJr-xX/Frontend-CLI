import { codecOf, fitWithin, isAudioFormat, type ConversionSettings, type Size, type VideoCodec } from '@tool/shared/convert';
import type { MediaInfo } from '@tool/shared/media';
import { encodeArgs, type Encoder } from '../ffmpeg/encoders';
import { number, TO_SDR } from '../ffmpeg/filters';

/** One run of FFmpeg, inside the partial folder. */
export interface Step {
  args: string[];
  /** Its part of the whole work. The parts add up to 1. */
  share: number;
}

/** How to reach a size: the shape of the picture and what it can spend. */
export interface Budget extends Size {
  /** Bits per second. */
  video: number;
  sound: number;
}

/** Under these bits per pixel it is better to have fewer pixels. */
const ENOUGH: Record<VideoCodec, number> = { h264: 0.045, h265: 0.03, vp9: 0.03 };
/** Under these the picture falls apart, whatever its size. */
const LEAST: Record<VideoCodec, number> = { h264: 0.02, h265: 0.013, vp9: 0.013 };
const SMALLER = [1080, 720, 540, 480, 360, 240];

/** `bytes` is what the file may have. Fails when no video can be that small. */
export function budgetFor(info: MediaInfo, settings: ConversionSettings, bytes: number): Budget {
  const codec = codecOf(settings);
  const fps = Math.min(info.video!.fps, settings.fps ?? Infinity);
  // The file itself takes a little, more so in a very long video.
  const total = (bytes * 8 * 0.97) / info.duration;
  const hasSound = settings.sound && info.audio !== null;
  const sound = !hasSound ? 0 : total > 1_000_000 ? 128_000 : total > 400_000 ? 96_000 : 48_000;
  const video = total - sound;
  const sizes = [settings.resolution, ...SMALLER.filter((side) => side < Math.min(settings.resolution ?? Infinity, info.video!.width, info.video!.height))].map((side) => fitWithin(info.video!, side));
  const spare = ({ width, height }: Size) => video / (width * height * fps);
  const chosen = sizes.find((size) => spare(size) >= ENOUGH[codec]) ?? sizes.at(-1)!;
  if (spare(chosen) < LEAST[codec]) {
    const needed = ((chosen.width * chosen.height * fps * LEAST[codec] + sound) * info.duration) / 8 / 0.97 / 1_000_000;
    throw new Error(`O vídeo é longo demais para caber nesse tamanho. O mínimo é cerca de ${Math.ceil(needed)} MB.`);
  }
  return { ...chosen, video, sound };
}

const soundArgs = (format: ConversionSettings['format'], bitrate = 160_000): string[] =>
  ({
    mp3: ['-c:a', 'libmp3lame', '-b:a', '192k'],
    wav: ['-c:a', 'pcm_s16le'],
    webm: ['-c:a', 'libopus', '-b:a', String(bitrate), '-ac', '2'],
    m4a: ['-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart'],
  })[format as string] ?? ['-c:a', 'aac', '-b:a', String(bitrate), '-ac', '2'];

/** The changes to the picture that are common to every format. */
function pictureFilters(info: MediaInfo, settings: ConversionSettings, size: Size): string[] {
  const video = info.video!;
  return [
    ...(settings.fps !== null && settings.fps < video.fps - 0.01 ? [`fps=${number(settings.fps)}`] : []),
    `scale=${size.width}:${size.height}:flags=lanczos`,
    'setsar=1',
    ...(video.hdr ? [TO_SDR] : []),
  ];
}

/** The runs that turn a file into another. The result is `output`, a name inside the partial folder. */
export function conversionSteps(info: MediaInfo, settings: ConversionSettings, { input, output, encoder, budget }: { input: string; output: string; encoder: Encoder; budget?: Budget }): Step[] {
  const { format } = settings;
  const from = ['-i', input];
  if (isAudioFormat(format)) return [{ args: [...from, '-map', '0:a:0', '-vn', ...soundArgs(format), output], share: 1 }];
  const filters = pictureFilters(info, settings, budget ?? fitWithin(info.video!, settings.resolution));
  if (format === 'gif') {
    // The colours are chosen first, in a run of their own. In a single one, all of the video would have to fit in memory.
    return [
      { args: [...from, '-map', '0:V:0', '-vf', [...filters, 'palettegen=stats_mode=diff'].join(','), '-frames:v', '1', '-update', '1', 'cores.png'], share: 0.4 },
      { args: [...from, '-i', 'cores.png', '-filter_complex', `[0:V:0]${filters.join(',')}[v];[v][1:v]paletteuse=dither=sierra2_4a:diff_mode=rectangle`, '-an', '-loop', '0', output], share: 0.6 },
    ];
  }
  const withSound = settings.sound && info.audio !== null;
  const picture = (pass?: 1 | 2) => [...from, '-map', '0:V:0', ...(withSound && pass !== 1 ? ['-map', '0:a:0'] : []), '-sn', '-dn', '-vf', filters.join(','), ...encodeArgs(encoder, { quality: settings.quality, ...(budget && { bitrate: budget.video, pass }) })];
  const wrap = [
    ...(encoder.codec === 'h265' && format !== 'mkv' ? ['-tag:v', 'hvc1'] : []),
    ...(withSound ? soundArgs(format, budget?.sound) : ['-an']),
    // The beginning of the file says all there is in it, so it plays while it arrives.
    ...(format === 'mp4' || format === 'mov' ? ['-movflags', '+faststart'] : []),
    output,
  ];
  if (!budget) return [{ args: [...picture(), ...wrap], share: 1 }];
  return [
    { args: [...picture(1), '-an', '-f', 'null', '-'], share: 0.4 },
    { args: [...picture(2), ...wrap], share: 0.6 },
  ];
}
