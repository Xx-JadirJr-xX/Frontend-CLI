import { stat } from 'node:fs/promises';
import { dirname, join, parse } from 'node:path';
import { codecOf, expectedBits, hasSizeLimit, isAudioFormat, roomFor, type ConversionSettings } from '@tool/shared/convert';
import type { MediaInfo } from '@tool/shared/media';
import { processor, type Encoders } from '../ffmpeg/encoders';
import { FfmpegError } from '../ffmpeg/errors';
import type { Ffmpeg } from '../ffmpeg/run';
import { checkRoom, type FreeSpace } from '../jobs/disk';
import { fileName, publish, type Partials } from '../jobs/partial';
import type { JobContext, JobSpec } from '../jobs/queue';
import { budgetFor, conversionSteps, type Budget, type Step } from './args';

export interface Workshop {
  ffmpeg: Ffmpeg;
  encoders: Encoders;
  partials: Partials;
  /** Only the tests give another. */
  free?: FreeSpace;
}

/** Runs one step after the other. `duration` is of the result, in seconds. */
export async function runSteps(ffmpeg: Ffmpeg, steps: Step[], cwd: string, duration: number, { signal, gate, progress }: JobContext): Promise<void> {
  let before = 0;
  for (const { args, share } of steps) {
    await ffmpeg.run(args, { cwd, signal, gate, onTime: (time) => progress(before + share * Math.min(1, time / duration)) });
    before += share;
    progress(before);
  }
}

/** Tries the graphics card, and goes back to the processor if it does not get to the end. */
export async function withFallback<T>(encoders: Encoders, codec: Parameters<Encoders['best']>[0], hardware: boolean, { signal, note }: JobContext, run: (encoder: Awaited<ReturnType<Encoders['best']>>) => Promise<T>): Promise<T> {
  const encoder = await encoders.best(codec, hardware);
  if (!encoder.card) return run(encoder);
  try {
    return await run(encoder);
  } catch (error) {
    // What has nothing to do with the card would go wrong again.
    if (signal.aborted || !(error instanceof FfmpegError) || /No space left|No such file|Permission denied/i.test(error.details)) throw error;
    note('A placa de vídeo não conseguiu. O processador está fazendo.');
    const result = await run(processor(codec));
    note('A placa de vídeo não conseguiu, e o processador fez no lugar dela.');
    return result;
  }
}

const ATTEMPTS = 4;

export const describeSettings = ({ format, codec, resolution, maxSize }: ConversionSettings): string => {
  if (isAudioFormat(format)) return format.toUpperCase();
  const parts = [format === 'webm' ? 'WebM' : format === 'gif' ? 'GIF' : `${format.toUpperCase()} em ${codec === 'h265' ? 'H.265' : 'H.264'}`];
  if (resolution) parts.push(`até ${resolution}p`);
  if (maxSize && hasSizeLimit(format)) parts.push(`até ${maxSize} MB`);
  return parts.join(', ');
};

export function conversion({ ffmpeg, encoders, partials, free }: Workshop, { path, info, folder }: { path: string; info: MediaInfo; folder: string | null }, settings: ConversionSettings): JobSpec {
  const { name, base } = parse(path);
  const place = folder ?? dirname(path);
  return {
    kind: 'convert',
    name: base,
    detail: describeSettings(settings),
    async run(context) {
      await checkRoom(place, roomFor(info, settings), free);
      const work = await partials.create(place, name);
      try {
        const output = `saida.${settings.format}`;
        const file = join(work, output);
        const limit = hasSizeLimit(settings.format) && settings.maxSize !== null ? settings.maxSize * 1_000_000 : null;
        const attempt = async (encoder: Parameters<typeof conversionSteps>[2]['encoder'], budget?: Budget) => {
          context.progress(0);
          await runSteps(ffmpeg, conversionSteps(info, settings, { input: path, output, encoder, budget }), work, info.duration, context);
          return (await stat(file)).size;
        };

        let budget = limit === null ? null : budgetFor(info, settings, limit);
        const codec = codecOf(settings);
        let size = Infinity;
        // With room to spare, the quality alone already fits, and gives a better picture. Otherwise the size leads from the start.
        if (budget === null || budget.video > expectedBits(info, settings)) size = await withFallback(encoders, codec, settings.hardware && !isAudioFormat(settings.format), context, (encoder) => attempt(encoder));
        if (limit !== null) {
          let bytes = limit;
          for (let left = ATTEMPTS; size > limit; left -= 1) {
            if (!left) throw new Error(`Não foi possível chegar a ${settings.maxSize} MB. Tente um tamanho um pouco maior.`);
            // Asks for less by as much as the last attempt went over.
            if (left < ATTEMPTS) budget = budgetFor(info, settings, (bytes *= (limit / size) * 0.97));
            context.note(left < ATTEMPTS ? 'Ajustando para caber no tamanho escolhido.' : null);
            size = await attempt(processor(codec), budget!);
            context.note(null);
          }
        }
        context.signal.throwIfAborted();
        return { file: await publish(file, place, `${fileName(name)} - convertido`, settings.format), size };
      } finally {
        await partials.remove(work);
      }
    },
  };
}
