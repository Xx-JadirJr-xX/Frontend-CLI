import type { Edits } from '@tool/shared/edits';
import type { Pixels } from '@tool/shared/pixels';
import type { PainterReply, PainterRequest } from './painter.worker';

export interface Painted {
  picture: Pixels;
  /** Every point is the one that goes to the file. Otherwise it is a smaller copy. */
  full: boolean;
}

type Waiting = { resolve: (painted: Painted) => void; reject: (error: Error) => void };
type Asked = PainterRequest extends infer Request ? (Request extends unknown ? Omit<Request, 'id'> : never) : never;

/** The worker with the picture that is open. */
export class Painter {
  private readonly worker = new Worker(new URL('./painter.worker.ts', import.meta.url), { type: 'module' });
  private readonly waiting = new Map<number, Waiting>();
  private last = 0;

  constructor(picture: Pixels) {
    this.worker.onmessage = ({ data }: MessageEvent<PainterReply>) => {
      const waiting = this.waiting.get(data.id);
      this.waiting.delete(data.id);
      if ('error' in data) waiting?.reject(new Error(data.error));
      else waiting?.resolve(data);
    };
    // The way it says that there was no memory, or that it could not start.
    this.worker.onerror = () => {
      for (const { reject } of this.waiting.values()) reject(new Error('Não foi possível desenhar a imagem. Ela pode ser grande demais para a memória livre.'));
      this.waiting.clear();
    };
    // The pixels go to the worker, and are no longer here.
    void this.ask({ type: 'load', picture }, [picture.data.buffer]).catch(() => {});
  }

  paint = (edits: Edits, live = false): Promise<Painted> => this.ask({ type: 'paint', edits, live });
  thumbnail = (edits: Edits): Promise<Painted> => this.ask({ type: 'thumbnail', edits });

  close(): void {
    this.worker.terminate();
    for (const { reject } of this.waiting.values()) reject(new Error('A imagem foi fechada.'));
    this.waiting.clear();
  }

  private ask(request: Asked, transfer: Transferable[] = []): Promise<Painted> {
    return new Promise((resolve, reject) => {
      const id = ++this.last;
      this.waiting.set(id, { resolve, reject });
      this.worker.postMessage({ ...request, id }, transfer);
    });
  }
}
