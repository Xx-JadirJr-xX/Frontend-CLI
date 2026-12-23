import { stat } from 'node:fs/promises';
import { z } from 'zod';
import type { MediaInfo } from '@tool/shared/media';
import type { Ffmpeg } from './run';

const text = z.string().default('');
const stream = z.object({
  codec_type: text,
  codec_name: text,
  width: z.number().default(0),
  height: z.number().default(0),
  pix_fmt: text,
  sample_aspect_ratio: text,
  avg_frame_rate: text,
  r_frame_rate: text,
  color_transfer: text,
  channels: z.number().default(0),
  duration: text,
  disposition: z.object({ attached_pic: z.number().default(0) }).default({ attached_pic: 0 }),
  side_data_list: z.array(z.object({ rotation: z.number().optional() }).loose()).default([]),
});
const answer = z.object({
  streams: z.array(stream).default([]),
  format: z.object({ format_name: text, duration: text }).default({ format_name: '', duration: '' }),
});

/** `30000/1001` as a number. null when it says nothing. */
function ratio(value: string): number | null {
  const [top = 0, bottom = 1] = value.split(/[/:]/).map(Number);
  const result = top / bottom;
  return Number.isFinite(result) && result > 0 ? result : null;
}

/** What FFprobe answered, in the terms of the tool. A duration of 0 means that it did not know. */
export function readProbe(value: unknown, size: number): MediaInfo {
  const { streams, format } = answer.parse(value);
  // The cover of a song is a video of one picture.
  const video = streams.find(({ codec_type, disposition }) => codec_type === 'video' && !disposition.attached_pic);
  const audio = streams.find(({ codec_type }) => codec_type === 'audio');
  const sideways = Math.abs(video?.side_data_list.find(({ rotation }) => rotation !== undefined)?.rotation ?? 0) % 180 === 90;
  const width = Math.round((video?.width ?? 0) * (ratio(video?.sample_aspect_ratio ?? '') ?? 1));
  const durations = [format.duration, video?.duration, audio?.duration].map(Number).filter((seconds) => seconds > 0);
  return {
    duration: durations[0] ?? 0,
    size,
    format: format.format_name,
    video: video
      ? {
          codec: video.codec_name,
          width: sideways ? video.height : width,
          height: sideways ? width : video.height,
          // Some files give the average as nothing, and others give the base of their clock as the rate.
          fps: Math.min(ratio(video.avg_frame_rate) ?? ratio(video.r_frame_rate) ?? 30, 240),
          pixelFormat: video.pix_fmt,
          hdr: /^(?:smpte2084|arib-std-b67)$/.test(video.color_transfer),
        }
      : null,
    audio: audio ? { codec: audio.codec_name, channels: audio.channels } : null,
  };
}

/** Describes a file, or fails with what is wrong with it. */
export async function probe(ffmpeg: Ffmpeg, path: string): Promise<MediaInfo> {
  const file = await stat(path);
  if (!file.isFile()) throw new Error('Não é um arquivo.');
  const info = readProbe(await ffmpeg.probe(['-show_streams', '-show_format', '-i', path]), file.size);
  if (/image2|_pipe\b/.test(info.format)) throw new Error('É uma imagem, e não um vídeo.');
  if (!info.video && !info.audio) throw new Error('Não tem imagem nem som.');
  if (!info.duration) {
    // Recordings made by a browser do not say how long they are. Going through one tells.
    let seconds = 0;
    await ffmpeg.run(['-i', path, '-map', '0:V:0?', '-map', '0:a:0?', '-c', 'copy', '-f', 'null', '-'], { onTime: (time) => (seconds = Math.max(seconds, time)) });
    info.duration = seconds;
  }
  if (!info.duration) throw new Error('Não foi possível saber a duração.');
  return info;
}
