import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { extname } from 'node:path';
import { Readable } from 'node:stream';
import { protocol } from 'electron';
import { MEDIA_SCHEME } from '@tool/shared/media';

/** Has to come before the app is ready. */
export function allowMediaScheme(): void {
  protocol.registerSchemesAsPrivileged([{ scheme: MEDIA_SCHEME, privileges: { standard: true, secure: true, stream: true, supportFetchAPI: true, corsEnabled: true } }]);
}

const TYPES: Record<string, string> = {
  '.mp4': 'video/mp4',
  '.m4v': 'video/mp4',
  '.mov': 'video/mp4',
  '.webm': 'video/webm',
  '.mkv': 'video/x-matroska',
  '.mp3': 'audio/mpeg',
  '.m4a': 'audio/mp4',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.opus': 'audio/ogg',
  '.flac': 'audio/flac',
  '.jpg': 'image/jpeg',
};

/** The part of a file that was asked for. null when it is not in the file. */
export function readRange(header: string | null, size: number): { start: number; end: number } | null {
  const match = /^bytes=(\d*)-(\d*)$/.exec(header ?? '');
  if (!match || (!match[1] && !match[2])) return { start: 0, end: size - 1 };
  // `-500` is the last 500 bytes.
  const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
  const end = match[1] && match[2] ? Math.min(Number(match[2]), size - 1) : size - 1;
  return start > end || start >= size ? null : { start, end };
}

export async function answerMedia(request: Request, find: (place: string, id: string) => string | null): Promise<Response> {
  const { host, pathname } = new URL(request.url);
  const path = find(host, pathname.slice(1));
  if (!path) return new Response(null, { status: 404 });
  const size = await stat(path).then((file) => file.size, () => null);
  if (size === null) return new Response(null, { status: 404 });
  // The page comes from a file, which has no origin. The sound can only be amplified with permission.
  const headers: Record<string, string> = { 'accept-ranges': 'bytes', 'access-control-allow-origin': '*', 'cache-control': 'no-store', 'content-type': TYPES[extname(path).toLowerCase()] ?? 'application/octet-stream' };
  const asked = request.headers.get('range');
  const range = readRange(asked, size);
  if (!range) return new Response(null, { status: 416, headers: { ...headers, 'content-range': `bytes */${size}` } });
  const stream = createReadStream(path, range);
  // The player gives up on most of what it asks for, each time the user goes to another moment.
  request.signal.addEventListener('abort', () => stream.destroy(), { once: true });
  headers['content-length'] = String(range.end - range.start + 1);
  if (asked) headers['content-range'] = `bytes ${range.start}-${range.end}/${size}`;
  return new Response(Readable.toWeb(stream) as ReadableStream, { status: asked ? 206 : 200, headers });
}

export const serveMedia = (find: (place: string, id: string) => string | null): void => protocol.handle(MEDIA_SCHEME, (request) => answerMedia(request, find));
