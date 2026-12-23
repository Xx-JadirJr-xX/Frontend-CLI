import { useEffect, useRef, type RefObject } from 'react';
import { tell } from '@platform/renderer/notices';
import { NO_ADJUST, type Edits } from '@tool/shared/edits';
import type { DrawnPixels } from '@tool/shared/ipc';
import { latestOnly } from '../common/latest';
import type { Painted, Painter } from './painter';
import { close, currentEdits, finishWriting, flush, useEditor } from './store';

function show(canvas: HTMLCanvasElement | null, { picture, full }: Painted): void {
  if (!canvas) return;
  const { width, height, data } = picture;
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  canvas.getContext('2d', { willReadFrequently: true })!.putImageData(new ImageData(data, width, height), 0, 0);
  canvas.dataset.state = full ? 'full' : 'live';
}

interface Request {
  edits: Edits;
  /** Still moving: the smaller copy is enough. */
  moving: boolean;
}

/** Time without changes before the picture in the list of edits is made again. */
const THUMBNAIL_PAUSE = 800;

/** Keeps the canvas showing the edits: a smaller copy at once, and every point as soon as nothing moves. */
export function usePainting(canvas: RefObject<HTMLCanvasElement | null>, painter: Painter, work: string, edits: Edits, moving: boolean): void {
  const queue = useRef<{ ask: (request: Request) => void }>(null);
  useEffect(() => {
    const fail = (error: unknown) => tell(error instanceof Error ? error.message : String(error), 'error');
    /** The smaller copy of what is asked is already on the screen. */
    let refining = false;
    const made = latestOnly<Request, Painted>(
      ({ edits, moving }) => painter.paint(edits, moving || !refining),
      (request, painted, more) => {
        show(canvas.current, painted);
        // What is on the screen is already old.
        if (more && canvas.current) canvas.current.dataset.state = 'waiting';
        refining = !more && !request.moving && !painted.full;
        // The same again, now with every point.
        if (refining) made.ask(request);
      },
      (error, more) => {
        refining = false;
        if (!more) fail(error);
      },
    );
    queue.current = made;
    return made.stop;
  }, [canvas, painter]);
  useEffect(() => {
    if (canvas.current) canvas.current.dataset.state = 'waiting';
    queue.current?.ask({ edits, moving });
  }, [canvas, painter, edits, moving]);

  useEffect(() => {
    if (moving) return;
    let old = false;
    const timer = setTimeout(() => void keepThumbnail(painter, work, edits, () => old), THUMBNAIL_PAUSE);
    return () => {
      old = true;
      clearTimeout(timer);
    };
  }, [painter, work, edits, moving]);
}

/** The original with the same shape as the result, to be seen over it. */
export function useOriginal(canvas: RefObject<HTMLCanvasElement | null>, painter: Painter, shapes: Edits['shapes'], wanted: boolean): void {
  useEffect(() => {
    if (!wanted) return;
    let gone = false;
    painter.paint({ shapes, adjust: NO_ADJUST, marks: [] }).then(
      (painted) => !gone && show(canvas.current, painted),
      () => {},
    );
    return () => void (gone = true);
  }, [canvas, painter, shapes, wanted]);
}

/** `isOld` says whether the edits changed since: the thumbnail could show what was just hidden. */
async function keepThumbnail(painter: Painter, work: string, edits: Edits, isOld = () => false): Promise<void> {
  try {
    const { picture } = await painter.thumbnail(edits);
    if (!isOld()) await window.app.saveThumbnail(work, bytesOf(picture));
  } catch {
    // The list shows a drawing in its place.
  }
}

/** Closes the picture. Its edits are kept, and the list shows how it is now. */
export async function leave(): Promise<void> {
  finishWriting();
  if (!(await flush())) return useEditor.setState({ losing: true });
  const { editing } = useEditor.getState();
  if (!editing) return;
  const edits = currentEdits();
  await keepThumbnail(editing.painter, editing.work, edits, () => currentEdits() !== edits);
  // A change made in the meantime is on its way to the disk too.
  if (await flush()) close();
  else useEditor.setState({ losing: true });
}

const bytesOf = ({ width, height, data }: Painted['picture']): DrawnPixels => ({ width, height, data: new Uint8Array(data.buffer) });

/** The points that go to the file, for what the user sees now. */
export async function finalPixels(): Promise<DrawnPixels> {
  const { editing } = useEditor.getState();
  if (!editing) throw new Error('Nenhuma imagem aberta.');
  return bytesOf((await editing.painter.paint(currentEdits())).picture);
}
