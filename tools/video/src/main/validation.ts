import { z } from 'zod';
import { FORMATS, QUALITIES, type ConversionSettings } from '@tool/shared/convert';
import type { MediaInfo } from '@tool/shared/media';
import { FONTS, LIMITS, PROJECT_RATES, ROTATIONS, type ExportSettings, type Project, type TextImage } from '@tool/shared/project';

/** Also the name of a file, so nothing else fits in it. */
export const id = z.uuid();
export const ids = z.array(id).min(1).max(500);
export const flag = z.boolean();
export const mediaKind = z.enum(['video', 'sound']);
/** What the preload script takes from a drop. */
export const dropped = z.array(z.string().min(1).max(4096)).max(500);

const side = z.number().int().min(2).max(16384);
const seconds = z.number().min(0).max(1_000_000);
const part = z.number().min(0).max(1);
const quality = z.enum(QUALITIES);
const codec = z.enum(['h264', 'h265']);
const resolution = z.number().int().min(100).max(4320).nullable();

export const conversionSettings: z.ZodType<ConversionSettings> = z.object({
  format: z.enum(FORMATS),
  codec,
  resolution,
  fps: z.number().min(1).max(240).nullable(),
  quality,
  maxSize: z.number().min(0.1).max(100_000).nullable(),
  sound: z.boolean(),
  hardware: z.boolean(),
});

export const exportSettings: z.ZodType<ExportSettings> = z.object({ format: z.enum(['mp4', 'mov', 'webm']), codec, resolution, quality, hardware: z.boolean() });

export const mediaInfo: z.ZodType<MediaInfo> = z.object({
  duration: seconds,
  size: z.number().min(0),
  format: z.string(),
  video: z.object({ codec: z.string(), width: z.number().positive(), height: z.number().positive(), fps: z.number().positive(), pixelFormat: z.string(), hdr: z.boolean() }).nullable(),
  audio: z.object({ codec: z.string(), channels: z.number() }).nullable(),
});

const volume = z.number().min(LIMITS.volume.min).max(LIMITS.volume.max);
const crop = z
  .object({ x: part, y: part, width: z.number().min(LIMITS.crop).max(1), height: z.number().min(LIMITS.crop).max(1) })
  .refine(({ x, y, width, height }) => x + width <= 1.000001 && y + height <= 1.000001);

const clip = z
  .object({ id, media: id, start: seconds, end: seconds, speed: z.number().min(LIMITS.speed.min).max(LIMITS.speed.max), volume, muted: z.boolean(), rotation: z.literal([...ROTATIONS]), crop: crop.nullable() })
  .refine(({ start, end }) => end > start);

const text = z
  .object({ id, text: z.string().max(LIMITS.text), start: seconds, end: seconds, x: part, y: part, size: z.number().min(0.02).max(0.5), font: z.enum(FONTS), bold: z.boolean(), color: z.string().regex(/^#[0-9a-f]{6}$/i), box: z.boolean() })
  .refine(({ start, end }) => end > start);

export const project: z.ZodType<Project> = z.object({
  id,
  name: z.string().trim().min(1).max(120),
  width: side,
  height: side,
  fps: z.literal([...PROJECT_RATES]),
  clips: z.array(clip).max(LIMITS.clips),
  texts: z.array(text).max(LIMITS.texts),
  soundtrack: z.object({ media: id, volume, offset: seconds, replace: z.boolean(), fade: z.boolean() }).nullable(),
});

const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

export const textImages: z.ZodType<TextImage[]> = z
  .array(z.object({ id, png: z.instanceof(Uint8Array).refine((data) => data.length < 50_000_000 && PNG.every((byte, index) => data[index] === byte)) }))
  .max(LIMITS.texts);
