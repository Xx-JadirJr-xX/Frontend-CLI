import { exportSize, fadeOf, placeClips } from '@tool/shared/edit';
import { placeInFrame } from '@tool/shared/layout';
import type { MediaInfo } from '@tool/shared/media';
import type { Clip, ExportSettings, Project, Soundtrack, TextItem } from '@tool/shared/project';
import { encodeArgs, type Encoder } from '../ffmpeg/encoders';
import { number, tempo, TO_SDR } from '../ffmpeg/filters';

const RATE = 48_000;
/**
 * Keeps loud sound from breaking. It looks 5 ms ahead, so the sound comes out that late, less one
 * sample. Newer versions can put it back by themselves, but the one of Ubuntu 22.04 cannot. The
 * silence before it is what pushes out the last 5 ms. Whoever uses it says where the sound ends.
 */
const LIMITER = [`aresample=${RATE}`, 'apad', 'alimiter=level=0:attack=5', `atrim=start_sample=${(RATE * 5) / 1000 - 1}`, 'asetpts=PTS-STARTPTS'];

/** A clip as it is made: a whole number of frames, and the texts that show up during it. */
export interface Piece {
  clip: Clip;
  frames: number;
  /** In seconds of the piece. */
  texts: { id: string; from: number; to: number }[];
}

/**
 * Cuts the timeline into pieces that begin and end exactly on a frame. The edges are rounded where
 * they are on the timeline, so what one piece loses the next one gets, and nothing adds up.
 */
export function planPieces(project: Pick<Project, 'clips' | 'fps'> & { texts: Pick<TextItem, 'id' | 'start' | 'end'>[] }): Piece[] {
  const frame = (seconds: number) => Math.round(seconds * project.fps);
  return placeClips(project).flatMap(({ clip, from, to }) => {
    const [first, last] = [frame(from), frame(to)];
    if (last <= first) return [];
    const texts = project.texts
      .map(({ id, start, end }) => ({ id, from: start - first / project.fps, to: end - first / project.fps }))
      .filter((text) => text.to > 0 && text.from < (last - first) / project.fps);
    return [{ clip, frames: last - first, texts }];
  });
}

export interface PieceFiles {
  input: string;
  info: MediaInfo;
  /** The picture of a text, inside the partial folder. */
  imageOf(text: string): string;
  video: string;
  sound: string;
}

/** Makes one piece: its picture, ready to be joined to the others, and its sound with no compression. */
export function pieceArgs(project: Project, settings: ExportSettings, encoder: Encoder, piece: Piece, { input, info, imageOf, video, sound }: PieceFiles): string[] {
  const { fps, soundtrack } = project;
  const { clip, frames, texts } = piece;
  const frame = exportSize(project, settings.resolution);
  const { crop, target } = placeInFrame(info.video!, clip, frame);
  const turn = { 0: [], 90: ['transpose=clock'], 180: ['hflip', 'vflip'], 270: ['transpose=cclock'] }[clip.rotation];
  const picture = [
    `setpts=PTS/${number(clip.speed)}`,
    `fps=${fps}:start_time=0`,
    // Square pixels before anything is measured.
    `scale=${info.video!.width}:${info.video!.height}`,
    'setsar=1',
    ...turn,
    `crop=${crop.width}:${crop.height}:${crop.x}:${crop.y}`,
    `scale=${target.width}:${target.height}:flags=lanczos:out_color_matrix=bt709:out_range=tv`,
    ...(info.video!.hdr ? [TO_SDR] : []),
    'format=yuv420p',
  ];
  // Over a black frame that goes on for longer than needed, but not forever, which some versions wait for. It fills what is around the video, and what is after it when the file is shorter than it says.
  const layers = [`color=black:size=${frame.width}x${frame.height}:rate=${fps}:duration=${number(frames / fps + 1)},setsar=1,scale=out_color_matrix=bt709:out_range=tv,format=yuv420p[fundo]`, `[0:V:0]${picture.join(',')}[v]`, `[fundo][v]overlay=${target.x}:${target.y}:eof_action=repeat[c0]`];
  texts.forEach(({ from, to }, index) => {
    layers.push(`[${index + 1}:v]scale=${frame.width}:${frame.height}:out_color_matrix=bt709,format=yuva420p[t${index}]`, `[c${index}][t${index}]overlay=0:0:enable='gte(t,${number(from)})*lt(t,${number(to)})'[c${index + 1}]`);
  });
  const samples = (frames * RATE) / fps;
  const silent = clip.muted || clip.volume === 0 || soundtrack?.replace || !info.audio;
  const heard = silent
    ? [`anullsrc=r=${RATE}:cl=stereo`]
    : ['[0:a:0]aresample=async=1:first_pts=0', ...tempo(clip.speed), ...(clip.volume !== 1 ? [`volume=${number(clip.volume)}`] : []), ...(clip.volume > 1 ? LIMITER : []), `aresample=${RATE}`, 'aformat=sample_fmts=s16:channel_layouts=stereo', 'apad'];
  layers.push(`${heard.join(',')},atrim=end_sample=${samples}[a]`);
  return [
    ...['-ss', number(clip.start), '-t', number(clip.end - clip.start), '-i', input],
    ...texts.flatMap(({ id }) => ['-i', imageOf(id)]),
    '-filter_complex',
    layers.join(';'),
    ...['-map', `[c${texts.length}]`, '-frames:v', String(frames), ...encodeArgs(encoder, { quality: settings.quality })],
    ...['-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv', '-video_track_timescale', '90000', '-f', 'mp4', video],
    ...['-map', '[a]', '-f', 's16le', sound],
  ];
}

/** The list of the pieces, for FFmpeg to read one after the other. The names are the tool's own. */
export const pieceList = (names: string[]): string => names.map((name) => `file '${name}'\n`).join('');

export const pieceLength = ({ frames }: Pick<Piece, 'frames'>, fps: number): number => frames / fps;

/** Joins the pieces, with the picture as it is, and puts the sound in place. */
export function joinArgs(settings: ExportSettings, encoder: Encoder, { list, sound, music, soundtrack, duration, output }: { list: string; sound: string; music: string | null; soundtrack: Soundtrack | null; duration: number; output: string }): string[] {
  const filters: string[] = [];
  if (soundtrack && music) {
    const fade = fadeOf(duration);
    const track = [
      `[2:a:0]atrim=start=${number(soundtrack.offset)}`,
      'asetpts=PTS-STARTPTS',
      `aresample=${RATE}`,
      'aformat=channel_layouts=stereo',
      `volume=${number(soundtrack.volume)}`,
      ...(soundtrack.fade ? [`afade=t=out:st=${number(duration - fade)}:d=${number(fade)}`] : []),
      `apad,atrim=end=${number(duration)}[m]`,
    ];
    filters.push(track.join(','), `[1:a][m]amix=inputs=2:duration=first:normalize=0,${LIMITER.join(',')},atrim=end=${number(duration)}[a]`);
  }
  return [
    ...['-f', 'concat', '-i', list, '-f', 's16le', '-ar', String(RATE), '-ac', '2', '-i', sound],
    // Again from its beginning until the video ends.
    ...(filters.length ? ['-stream_loop', '-1', '-i', music!, '-filter_complex', filters.join(';')] : []),
    ...['-map', '0:v', '-map', filters.length ? '[a]' : '1:a', '-c:v', 'copy'],
    ...(encoder.codec === 'h265' ? ['-tag:v', 'hvc1'] : []),
    ...(settings.format === 'webm' ? ['-c:a', 'libopus', '-b:a', '160k'] : ['-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart']),
    ...['-t', number(duration), output],
  ];
}
