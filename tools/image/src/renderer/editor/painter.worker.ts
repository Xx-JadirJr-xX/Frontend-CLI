// Draws away from the page, which goes on answering while a large picture is worked on.
import type { Edits } from '@tool/shared/edits';
import type { Pixels } from '@tool/shared/pixels';
import { Renderer, smallerCopy } from '@tool/shared/pixels/render';
import { resize } from '@tool/shared/pixels/resize';
import { drawMarks } from './draw';

export type PainterRequest = { id: number } & ({ type: 'load'; picture: Pixels } | { type: 'paint'; edits: Edits; live: boolean } | { type: 'thumbnail'; edits: Edits });

export type PainterReply = { id: number } & ({ picture: Pixels; full: boolean } | { error: string });

/** In the list of edits that are kept. */
const THUMBNAIL = 320;

/** What the DOM calls `self`, seen as the worker it is. */
const port = self as unknown as { onmessage: (event: MessageEvent<PainterRequest>) => void; postMessage: (reply: PainterReply, transfer?: Transferable[]) => void };

let full: Renderer | null = null;
let live: Renderer | null = null;

function answer(request: PainterRequest): { picture: Pixels; full: boolean } {
  if (request.type === 'load') {
    const smaller = smallerCopy(request.picture);
    full = new Renderer(request.picture, 1, drawMarks);
    live = smaller && new Renderer(smaller.picture, smaller.scale, drawMarks);
    return { picture: { width: 0, height: 0, data: new Uint8ClampedArray() }, full: true };
  }
  if (!full) throw new Error('Nenhuma imagem aberta.');
  if (request.type === 'paint') return request.live && live ? { picture: live.render(request.edits), full: false } : { picture: full.render(request.edits), full: true };
  const picture = (live ?? full).render(request.edits);
  const scale = Math.min(1, THUMBNAIL / Math.max(picture.width, picture.height));
  return { picture: resize(picture, Math.max(1, Math.round(picture.width * scale)), Math.max(1, Math.round(picture.height * scale))), full: false };
}

port.onmessage = ({ data }) => {
  try {
    const result = answer(data);
    port.postMessage({ id: data.id, ...result }, [result.picture.data.buffer]);
  } catch (error) {
    port.postMessage({ id: data.id, error: error instanceof Error ? error.message : String(error) });
  }
};
