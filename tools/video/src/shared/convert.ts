import type { MediaInfo } from './media';

export const VIDEO_FORMATS = ['mp4', 'mov', 'mkv', 'webm', 'gif'] as const;
export const AUDIO_FORMATS = ['mp3', 'm4a', 'wav'] as const;
export const FORMATS = [...VIDEO_FORMATS, ...AUDIO_FORMATS] as const;
export type Format = (typeof FORMATS)[number];
export const QUALITIES = ['high', 'medium', 'low'] as const;
export type Quality = (typeof QUALITIES)[number];
/** `vp9` is what WebM uses, and nobody chooses it. */
export type VideoCodec = 'h264' | 'h265' | 'vp9';

export interface ConversionSettings {
  format: Format;
  codec: 'h264' | 'h265';
  /** The most the shorter side can have. null keeps what the video has. Never makes it larger. */
  resolution: number | null;
  /** The most frames per second. null keeps what the video has. */
  fps: number | null;
  quality: Quality;
  /** The most the file can have, in millions of bytes. */
  maxSize: number | null;
  sound: boolean;
  /** Uses the graphics card when there is one that can. */
  hardware: boolean;
}

export const RESOLUTIONS = [2160, 1440, 1080, 720, 480, 360] as const;
export const FRAME_RATES = [60, 30, 24, 15, 12] as const;

const base: ConversionSettings = { format: 'mp4', codec: 'h264', resolution: null, fps: null, quality: 'medium', maxSize: null, sound: true, hardware: true };

export interface Preset {
  id: string;
  name: string;
  summary: string;
  settings: ConversionSettings;
}

export const PRESETS: Preset[] = [
  { id: 'whatsapp', name: 'Para o WhatsApp', summary: 'MP4 em 720p, com até 64 MB', settings: { ...base, resolution: 720, fps: 30, maxSize: 64 } },
  { id: 'web', name: 'Para a web', summary: 'MP4 em 1080p, que abre em qualquer lugar', settings: { ...base, resolution: 1080, fps: 60 } },
  { id: 'smaller', name: 'Menor arquivo', summary: 'MP4 em H.265, para guardar', settings: { ...base, codec: 'h265' } },
  { id: 'audio', name: 'Só o áudio', summary: 'MP3', settings: { ...base, format: 'mp3' } },
  { id: 'gif', name: 'GIF', summary: 'Animação curta e sem som, em 360p', settings: { ...base, format: 'gif', resolution: 360, fps: 12 } },
];

const isOneOf = <T extends string>(list: readonly T[], value: string): value is T => (list as readonly string[]).includes(value);
export const isAudioFormat = (format: Format): boolean => isOneOf(AUDIO_FORMATS, format);
export const codecOf = ({ format, codec }: ConversionSettings): VideoCodec => (format === 'webm' ? 'vp9' : codec);
/** A GIF and a sound have no limit of size: there is little to give up in them. */
export const hasSizeLimit = (format: Format): boolean => format !== 'gif' && !isAudioFormat(format);

/** What stops a file from being converted this way. null when nothing does. */
export function obstacle(info: MediaInfo, { format }: ConversionSettings): string | null {
  if (isAudioFormat(format)) return info.audio ? null : 'Este vídeo não tem som.';
  if (!info.video) return 'Este arquivo só tem som. Escolha um formato de áudio.';
  return null;
}

export interface Size {
  width: number;
  height: number;
}

/** Video formats only take even numbers. */
export const even = (value: number): number => Math.max(2, Math.round(value / 2) * 2);

/** The same shape, with the shorter side no longer than `limit`. */
export function fitWithin({ width, height }: Size, limit: number | null): Size {
  const scale = limit === null ? 1 : Math.min(1, limit / Math.min(width, height));
  return { width: even(width * scale), height: even(height * scale) };
}

/** Bits that a pixel takes in H.264, on a video with a lot of movement. Others take less. */
const BITS_PER_PIXEL: Record<Quality, number> = { high: 0.25, medium: 0.14, low: 0.08 };
const SOUND_BITS = 192_000;

export const videoBits = ({ width, height }: Size, fps: number, quality: Quality): number => width * height * fps * BITS_PER_PIXEL[quality];

/** What the picture takes at the chosen quality, in bits per second. On the high side. */
export const expectedBits = (info: MediaInfo, { resolution, fps, quality }: ConversionSettings): number => videoBits(fitWithin(info.video!, resolution), Math.min(info.video!.fps, fps ?? Infinity), quality);

/** How many bytes to have free before starting. A guess: a disk that fills up later is dealt with too. */
export function roomFor(info: MediaInfo, settings: ConversionSettings): number {
  const { format, maxSize } = settings;
  if (format === 'wav') return info.duration * 192_000;
  if (isAudioFormat(format)) return (info.duration * SOUND_BITS) / 8;
  if (format === 'gif') {
    const { width, height } = fitWithin(info.video!, settings.resolution);
    return width * height * Math.min(info.video!.fps, settings.fps ?? Infinity) * info.duration * 0.5;
  }
  // A result many times larger than the original does not happen.
  const bytes = Math.min((info.duration * (expectedBits(info, settings) + SOUND_BITS)) / 8, info.size * 4);
  // The first attempt can go over the limit before it is known.
  return maxSize === null ? bytes : Math.min(bytes, maxSize * 3_000_000);
}
