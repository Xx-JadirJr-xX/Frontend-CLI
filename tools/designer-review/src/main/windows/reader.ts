import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { z } from 'zod';
import { watched, view, windows, type OpenWindow, type View, type Watched } from './schema';

/** Made from the folder `reader` when the tool is built. */
const PROGRAM = join(__dirname, '../reader/window-reader.exe');
/** A program that is busy may take long to tell what it shows. */
const LIMIT = 60_000;

const answer = z.union([z.object({ watched }), z.object({ id: z.number(), error: z.string() }), z.object({ id: z.number(), result: z.unknown() })]);
const yes = z.boolean();

/** Our side of `window-reader.exe`, which looks at and drives the windows of other programs. One request at a time. */
export class WindowReader {
  private readonly child: ChildProcessWithoutNullStreams;
  private readonly waiting = new Map<number, { resolve: (value: unknown) => void; reject: (error: Error) => void }>();
  private last = 0;
  private ended: Error | null = null;
  onWatched: ((step: Watched) => void) | null = null;

  constructor(private readonly signal?: AbortSignal) {
    signal?.throwIfAborted();
    if (process.platform !== 'win32') throw new Error('Só dá para comparar programas no Windows. Aqui, a aplicação é um site: informe o endereço dela.');
    if (!existsSync(PROGRAM)) throw new Error('Falta o leitor de janelas, que vem com a Dev Workstation. O antivírus pode tê-lo removido. Baixe o programa de novo.');
    this.child = spawn(PROGRAM, [String(process.pid)], { windowsHide: true });
    this.child.on('error', (error) => this.fail(new Error(`O leitor de janelas não abriu. O antivírus pode ter bloqueado. (${error.message})`)));
    this.child.on('exit', () => this.fail(new Error('O leitor de janelas foi encerrado.')));
    this.child.stdin.on('error', () => {});
    createInterface({ input: this.child.stdout }).on('line', (line) => this.onLine(line));
    signal?.addEventListener('abort', this.onAbort, { once: true });
  }

  private readonly onAbort = () => {
    this.fail(this.signal!.reason as Error);
    this.close();
  };

  private fail(error: Error): void {
    this.ended ??= error;
    for (const { reject } of this.waiting.values()) reject(error);
    this.waiting.clear();
  }

  private onLine(line: string): void {
    let told: z.infer<typeof answer>;
    try {
      told = answer.parse(JSON.parse(line));
    } catch {
      return;
    }
    if ('watched' in told) return this.onWatched?.(told.watched);
    const request = this.waiting.get(told.id);
    this.waiting.delete(told.id);
    if ('error' in told) request?.reject(new Error(told.error));
    else request?.resolve(told.result);
  }

  private async ask<T>(schema: z.ZodType<T>, what: string, more: object = {}): Promise<T> {
    if (this.ended) throw this.ended;
    const id = ++this.last;
    const { promise, resolve, reject } = Promise.withResolvers<unknown>();
    this.waiting.set(id, { resolve, reject });
    const timer = setTimeout(() => {
      this.waiting.delete(id);
      reject(new Error('A aplicação parou de responder.'));
    }, LIMIT);
    this.child.stdin.write(`${JSON.stringify({ id, do: what, ...more })}\n`);
    try {
      return schema.parse(await promise);
    } finally {
      clearTimeout(timer);
    }
  }

  windows = (): Promise<OpenWindow[]> => this.ask(windows, 'windows');
  /** From here on, everything is about this window. `whole` counts its title and borders as part of it. */
  attach = (window: number, whole: boolean) => this.ask(z.number(), 'attach', { window, whole });
  /** false when the program did not stop moving. */
  fit = (width: number, height: number) => this.ask(yes, 'fit', { width, height });
  look = (picture = true): Promise<View> => this.ask(view, 'look', { picture });
  glance = () => this.ask(z.string(), 'glance');
  settle = (limit: number) => this.ask(yes, 'settle', { limit });
  click = (element: number) => this.ask(yes, 'click', { element });
  hover = (element: number) => this.ask(yes, 'hover', { element });
  focus = (element: number) => this.ask(yes, 'focus', { element });
  type = (element: number, text: string) => this.ask(yes, 'type', { element, text });
  choose = (element: number, option: string) => this.ask(yes, 'choose', { element, option });
  options = (element: number) => this.ask(z.array(z.string()).max(50), 'options', { element });
  show = (element: number) => this.ask(yes, 'show', { element });
  press = (key: number) => this.ask(yes, 'press', { key });
  scroll = (y: number) => this.ask(yes, 'scroll', { y });
  front = () => this.ask(yes, 'front');
  /** Asks the program to close, as the button of its window does. */
  closeWindow = () => this.ask(yes, 'close');
  watch = () => this.ask(yes, 'watch');
  unwatch = () => this.ask(yes, 'unwatch');

  /** Ends by itself after putting the window back as it was. */
  close(): void {
    this.signal?.removeEventListener('abort', this.onAbort);
    this.ended ??= new Error('O leitor de janelas foi encerrado.');
    this.child.stdin.end();
    const late = setTimeout(() => this.child.kill(), 5000);
    this.child.once('exit', () => clearTimeout(late));
  }
}
