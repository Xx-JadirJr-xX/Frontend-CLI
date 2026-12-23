import { createReadStream, createWriteStream } from 'node:fs';
import { rm, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { videoBits } from '@tool/shared/convert';
import { durationOf, exportSize } from '@tool/shared/edit';
import type { MediaInfo } from '@tool/shared/media';
import type { ExportSettings, Project, TextImage } from '@tool/shared/project';
import { describeSettings, withFallback, type Workshop } from '../convert/run';
import type { Encoder } from '../ffmpeg/encoders';
import { checkRoom } from '../jobs/disk';
import { fileName, publish } from '../jobs/partial';
import type { JobContext, JobSpec } from '../jobs/queue';
import { joinArgs, pieceArgs, pieceLength, pieceList, planPieces } from './args';

export interface ExportSource {
  project: Project;
  settings: ExportSettings;
  texts: TextImage[];
  fileOf(media: string): { path: string; info: MediaInfo };
  /** Where the result goes. */
  folder: string;
}

/** The part of the work that goes into the pieces. Joining them is quick. */
const PIECES = 0.95;

export function exportation({ ffmpeg, encoders, partials, free }: Workshop, { project, settings, texts, fileOf, folder }: ExportSource): JobSpec {
  const name = fileName(project.name);
  const pieces = planPieces(project);
  const total = pieces.reduce((sum, piece) => sum + pieceLength(piece, project.fps), 0);
  const codec = settings.format === 'webm' ? 'vp9' : settings.codec;

  const make = async (encoder: Encoder, work: string, { signal, gate, progress }: JobContext) => {
    progress(0);
    const sound = join(work, 'som.pcm');
    await rm(sound, { force: true });
    const names: string[] = [];
    let before = 0;
    for (const [index, piece] of pieces.entries()) {
      const { path, info } = fileOf(piece.clip.media);
      const video = `trecho-${index}.mp4`;
      const files = { input: path, info, video, sound: 'trecho.pcm', imageOf: (id: string) => `texto-${texts.findIndex((text) => text.id === id)}.png` };
      const length = pieceLength(piece, project.fps);
      await ffmpeg.run(pieceArgs(project, settings, encoder, piece, files), { cwd: work, signal, gate, onTime: (time) => progress(((before + Math.min(time, length)) / total) * PIECES) });
      await pipeline(createReadStream(join(work, 'trecho.pcm')), createWriteStream(sound, { flags: 'a' }), { signal });
      names.push(video);
      before += length;
    }
    await writeFile(join(work, 'lista.txt'), pieceList(names));
    const { soundtrack } = project;
    const output = `saida.${settings.format}`;
    const music = soundtrack && fileOf(soundtrack.media).path;
    await ffmpeg.run(joinArgs(settings, encoder, { list: 'lista.txt', sound: 'som.pcm', music, soundtrack, duration: total, output }), { cwd: work, signal, gate, onTime: (time) => progress(PIECES + (1 - PIECES) * Math.min(1, time / total)) });
    return join(work, output);
  };

  return {
    kind: 'export',
    name: project.name,
    detail: describeSettings({ ...settings, fps: null, maxSize: null, sound: true }),
    async run(context) {
      // The pieces and the result are there at the same time, and the sound of the pieces has no compression.
      const bytes = durationOf(project) * ((2 * videoBits(exportSize(project, settings.resolution), project.fps, settings.quality)) / 8 + 192_000);
      await checkRoom(folder, bytes, free);
      const work = await partials.create(folder, name);
      try {
        for (const [index, { png }] of texts.entries()) await writeFile(join(work, `texto-${index}.png`), png);
        const file = await withFallback(encoders, codec, settings.hardware, context, (encoder) => make(encoder, work, context));
        const { size } = await stat(file);
        context.signal.throwIfAborted();
        return { file: await publish(file, folder, name, settings.format), size };
      } finally {
        await partials.remove(work);
      }
    },
  };
}
