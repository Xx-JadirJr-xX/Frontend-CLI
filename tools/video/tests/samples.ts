import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll } from 'vitest';
import type { ConversionSettings } from '@tool/shared/convert';
import type { MediaInfo } from '@tool/shared/media';
import { Encoders } from '@tool/main/ffmpeg/encoders';
import { probe } from '@tool/main/ffmpeg/probe';
import { Ffmpeg, findPrograms, Gate, programFile } from '@tool/main/ffmpeg/run';
import { Partials } from '@tool/main/jobs/partial';
import type { JobContext } from '@tool/main/jobs/queue';

export const programs = findPrograms(join(__dirname, '..', 'out', 'main'));
export const ffmpeg = new Ffmpeg(programs);

/** A folder for the tests of a file, gone at the end. */
export function workFolder(): string {
  const folder = mkdtempSync(join(tmpdir(), 'video-teste-'));
  afterAll(() => rmSync(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));
  return folder;
}

export const make = (args: string[]) => execFileSync(join(programs, programFile('ffmpeg')), ['-hide_banner', '-v', 'error', '-nostdin', '-y', ...args]);

interface Sample {
  seconds?: number;
  size?: string;
  fps?: number | string;
  sound?: boolean;
  /** Other options for the encoder. */
  extra?: string[];
}

/** A short video with a moving pattern and a tone. */
export function sample(file: string, { seconds = 2, size = '320x180', fps = 30, sound = true, extra = ['-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p'] }: Sample = {}): string {
  make([
    ...['-f', 'lavfi', '-i', `testsrc2=size=${size}:rate=${fps}:duration=${seconds}`],
    ...(sound ? ['-f', 'lavfi', '-i', `sine=frequency=440:sample_rate=44100:duration=${seconds}`, '-c:a', file.endsWith('.webm') ? 'libopus' : 'aac'] : []),
    ...extra,
    file,
  ]);
  return file;
}

export const infoOf = (path: string): Promise<MediaInfo> => probe(ffmpeg, path);

/** Everything a job needs, writing down what it says. Without the graphics card, so the result is the same everywhere. */
export function workshop(folder: string, cards: ConstructorParameters<typeof Encoders>[1] = []) {
  return { ffmpeg, encoders: new Encoders(ffmpeg, cards), partials: new Partials(join(folder, 'parciais.json')) };
}

export function context(signal = new AbortController().signal): JobContext & { notes: (string | null)[]; steps: number[] } {
  const notes: (string | null)[] = [];
  const steps: number[] = [];
  return { signal, gate: new Gate(), note: (text) => notes.push(text), progress: (done) => steps.push(done), notes, steps };
}

export const settings = (changes: Partial<ConversionSettings> = {}): ConversionSettings => ({ format: 'mp4', codec: 'h264', resolution: null, fps: null, quality: 'low', maxSize: null, sound: true, hardware: false, ...changes });

export const partialsIn = (folder: string): string[] => readdirSync(folder).filter((name) => name.includes('.parcial-'));

/** The colour of one pixel of a video, at a moment of it. */
export function pixel(file: string, seconds: number, x: number, y: number): number[] {
  const args = ['-hide_banner', '-v', 'error', '-ss', String(seconds), '-i', file, '-frames:v', '1', '-vf', `format=rgb24,crop=1:1:${x}:${y}:exact=1`, '-f', 'rawvideo', '-'];
  return [...execFileSync(join(programs, programFile('ffmpeg')), args)];
}

/** How loud a file is, in decibels. Silence is around -91. */
export function loudness(file: string, from = 0, seconds = 100): number {
  const { stderr } = spawnFfmpeg(['-ss', String(from), '-t', String(seconds), '-i', file, '-map', '0:a:0', '-af', 'volumedetect', '-f', 'null', '-']);
  return Number(/mean_volume: (-?[\d.]+|-inf) dB/.exec(stderr)?.[1]?.replace('-inf', '-91'));
}

const spawnFfmpeg = (args: string[]) => spawnSync(join(programs, programFile('ffmpeg')), ['-hide_banner', '-nostdin', ...args], { encoding: 'utf8' });

/** Frames and samples, counted one by one. */
export function countFrames(file: string, stream = 'v:0'): number {
  const text = execFileSync(join(programs, programFile('ffprobe')), ['-v', 'error', '-select_streams', stream, '-count_frames', '-show_entries', 'stream=nb_read_frames', '-of', 'csv=p=0', file], { encoding: 'utf8' });
  return Number(text.trim().split(/\D/)[0]);
}
