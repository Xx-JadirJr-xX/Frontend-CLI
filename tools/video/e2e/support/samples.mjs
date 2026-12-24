// Short videos made here, and what the tests ask about the results.
import { execFileSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

/** On Linux the ones of the system. */
const programs = process.platform === 'win32' ? resolve(import.meta.dirname, '../../ffmpeg') : '/usr/bin';
const suffix = process.platform === 'win32' ? '.exe' : '';
const run = (program, args) => execFileSync(join(programs, program + suffix), ['-v', 'error', ...args], { encoding: 'utf8' });

export const workFolder = () => mkdtempSync(join(tmpdir(), 'video-e2e-'));

/** A moving pattern and a tone, or a single colour. */
export function sample(file, { seconds = 2, size = '640x360', color = null, video = ['-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p'] } = {}) {
  run('ffmpeg', ['-y', '-f', 'lavfi', '-i', `${color ? `color=${color}:` : 'testsrc2='}size=${size}:rate=30:duration=${seconds}`, '-f', 'lavfi', '-i', `sine=frequency=440:duration=${seconds}`, ...video, '-c:a', file.endsWith('.avi') ? 'pcm_s16le' : 'aac', file]);
  return file;
}

export const tone = (file, seconds) => (run('ffmpeg', ['-y', '-f', 'lavfi', '-i', `sine=frequency=880:duration=${seconds}`, file]), file);

export function probe(file) {
  const { streams, format } = JSON.parse(run('ffprobe', ['-of', 'json', '-show_streams', '-show_format', file]));
  const video = streams.find((stream) => stream.codec_type === 'video');
  // Older versions, as the one of Ubuntu, count the silence that AAC puts at the start.
  const duration = process.platform === 'win32' ? Number(format.duration) : Math.round(Number(format.duration) * 10) / 10;
  return { duration, codec: video?.codec_name, width: video?.width, height: video?.height, sound: streams.find((stream) => stream.codec_type === 'audio')?.codec_name };
}

/** Red, green and blue of one pixel. */
export const pixel = (file, second, x, y) => [...execFileSync(join(programs, `ffmpeg${suffix}`), ['-v', 'error', '-ss', String(second), '-i', file, '-frames:v', '1', '-vf', `format=rgb24,crop=1:1:${x}:${y}:exact=1`, '-f', 'rawvideo', '-'])];

/** Answers the next questions about files with these paths. */
export const choose = (app, ...filePaths) =>
  app.evaluate(({ dialog }, paths) => {
    dialog.showOpenDialog = async () => ({ canceled: paths.length === 0, filePaths: paths });
  }, filePaths);
