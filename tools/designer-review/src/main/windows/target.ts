import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { nativeImage } from 'electron';
import type { Size, StepAction, WindowTarget as Program } from '@tool/shared/model';
import { labelOf } from '@tool/shared/steps';
import { AGAIN, fileOf } from '@tool/shared/target';
import type { Capture } from '../browser/page';
import type { Control, Recorded } from '../browser/schema';
import type { Target } from '../target';
import { toBitmap } from '../bitmap';
import { findElement, findWindow, locatorOf, own, textOf, tidy } from './find';
import { windowLooks } from './looks';
import { WindowReader } from './reader';
import { isControl, roleOf } from './roles';
import type { Element, OpenWindow, View, Watched } from './schema';

const OPEN_LIMIT = 45_000;
const CLOSE_LIMIT = 10_000;
const FIND_LIMIT = 6000;
const KEYS: Record<string, number> = { Enter: 0x0d, Escape: 0x1b, Tab: 0x09, ArrowUp: 0x26, ArrowDown: 0x28 };

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Programs made with Chromium only tell what they show when they are opened like this, and stop drawing behind others. */
const isChromium = (program: string) => ['resources.pak', 'chrome_100_percent.pak', 'icudtl.dat'].some((file) => existsSync(join(dirname(program), file)));
const CHROMIUM_ARGS = ['--force-renderer-accessibility', '--disable-features=CalculateNativeWinOcclusion'];

/** Tells a window from all others, while it is open. */
export type LiveWindow = Pick<OpenWindow, 'window' | 'process'>;

export interface WindowOptions {
  program: Program;
  /** null leaves the window as it is. */
  size: Size | null;
  signal?: AbortSignal;
  /** The very window the user picked, or that was opened for them. Others may have the same title. */
  live?: LiveWindow;
  onLive?: (window: LiveWindow) => void;
  /** Follows what the user does. */
  onRecorded?: (step: Recorded) => void;
}

function toRecorded(told: Watched): Recorded {
  if (told.do === 'press') return told;
  const { kind, name, role, path, x, y, secret, value } = told.on;
  const on = { role: roleOf({ kind, role }), name: tidy(name), text: told.do === 'click' ? tidy(name, 100) : '', path, x, y };
  return told.do === 'click' ? { do: 'click', on, submits: false } : { do: 'type', on, text: secret ? '' : value.slice(0, 5000), secret };
}

const isSame = (a: LiveWindow, b: LiveWindow) => a.window === b.window && a.process === b.process;

/** A program of Windows, driven the way a screen reader would: without taking the mouse from the user when it can be avoided. */
export class WindowTarget implements Target {
  private readonly reader: WindowReader;
  private seen: Element[] = [];
  private title = '';
  private notes = new Set<string>();

  constructor(private readonly options: WindowOptions) {
    this.reader = new WindowReader(options.signal);
    this.reader.onWatched = (told) => options.onRecorded?.(toRecorded(told));
  }

  private pause = async (ms: number) => {
    await pause(ms);
    this.options.signal?.throwIfAborted();
  };

  /** Among those of the program, without the ones in `except`. */
  private async find(except: OpenWindow[] = []): Promise<OpenWindow | null> {
    const { program, live } = this.options;
    const windows = (await this.reader.windows()).filter((window) => !except.some((other) => isSame(window, other)));
    return windows.find((window) => live && isSame(window, live) && window.program.toLowerCase() === program.program.toLowerCase()) ?? findWindow(windows, program.program, program.title);
  }

  private async launch(): Promise<OpenWindow> {
    const { program } = this.options.program;
    if (!existsSync(program) || !/\.exe$/i.test(program)) throw new Error(`Não encontrei ${fileOf(program)} em ${dirname(program)}. Abra o programa e tente de novo.`);
    const before = await this.reader.windows();
    const child = spawn(program, isChromium(program) ? CHROMIUM_ARGS : [], { cwd: dirname(program), detached: true, stdio: 'ignore' });
    const failed = new Promise<never>((_resolve, reject) => child.once('error', (error) => reject(new Error(`Não foi possível abrir ${fileOf(program)}. (${error.message})`))));
    failed.catch(() => {});
    child.unref();
    const wait = async () => {
      for (const end = Date.now() + OPEN_LIMIT; Date.now() < end; ) {
        await this.pause(300);
        const window = await this.find(before);
        if (window) return window;
      }
      throw new Error(`${fileOf(program)} não mostrou nenhuma janela.`);
    };
    return Promise.race([wait(), failed]);
  }

  async open(start: string): Promise<void> {
    const { program, size } = this.options;
    let window = await this.find();
    if (window && start === AGAIN) {
      await this.reader.attach(window.window, program.frame);
      const closing = window;
      await this.reader.closeWindow();
      for (const end = Date.now() + CLOSE_LIMIT; (await this.reader.windows()).some((other) => isSame(other, closing)); await this.pause(200)) if (Date.now() > end) throw new Error('O programa não fechou. Veja se ele está perguntando algo, feche-o e tente de novo.');
      window = null;
    }
    window ??= await this.launch();
    this.options.onLive?.(window);
    await this.reader.attach(window.window, program.frame);
    if (size) await this.reader.fit(size.width, size.height);
    await this.look(false);
  }

  private async look(picture: boolean): Promise<View> {
    const view = await this.reader.look(picture);
    this.seen = view.elements;
    this.title = view.title;
    if (own(view.elements).length < 3) this.notes.add(isChromium(this.options.program.program) ? 'O programa não disse o que há na janela. Feche-o e deixe a ferramenta abri-lo.' : 'O programa não disse o que há na janela, então só a imagem foi comparada. Se ele roda como administrador, a ferramenta não consegue lê-lo.');
    return view;
  }

  private async locate(on: Parameters<typeof findElement>[1]) {
    for (const end = Date.now() + FIND_LIMIT; ; await this.pause(300)) {
      const found = findElement(this.seen, on);
      if (found) return found;
      if (Date.now() > end) throw new Error(`Não encontrei "${labelOf(on)}" na janela.`);
      await this.look(false);
    }
  }

  async act(step: StepAction): Promise<'name' | 'text' | 'path' | 'place' | null> {
    await this.look(false);
    let by: 'name' | 'text' | 'path' | 'place' | null = null;
    const located = async (on: Parameters<typeof findElement>[1]) => {
      const found = await this.locate(on);
      by = found.by;
      return found.element;
    };
    switch (step.do) {
      case 'open':
        throw new Error('Um programa não abre endereços.');
      case 'click': {
        const element = await located(step.on);
        await this.reader.click(element.id);
        break;
      }
      case 'hover':
        await this.reader.hover((await located(step.on)).id);
        break;
      case 'focus':
        await this.reader.focus((await located(step.on)).id);
        break;
      case 'type':
        await this.reader.type((await located(step.on)).id, step.text);
        break;
      case 'select':
        await this.reader.choose((await located(step.on)).id, step.value);
        break;
      case 'press':
        if (!KEYS[step.key]) throw new Error(`Tecla desconhecida: ${step.key}`);
        await this.reader.press(KEYS[step.key]!);
        break;
      case 'scroll':
        await this.reader.scroll(step.y);
        break;
      case 'wait':
        for (const end = Date.now() + step.seconds * 1000; Date.now() < end; await this.pause(Math.min(300, Math.max(1, end - Date.now())))) if (step.text && (await this.text()).includes(step.text)) return null;
        if (step.text) throw new Error(`O texto "${step.text}" não apareceu em ${step.seconds} s.`);
        break;
    }
    await this.look(false);
    return by;
  }

  async capture(): Promise<Capture> {
    const { width, height, quiet, full, picture } = await this.look(true);
    const png = Buffer.from(picture, 'base64');
    const notes = [...this.notes];
    const { size } = this.options;
    if (size && (Math.abs(size.width - width) > 1 || Math.abs(size.height - height) > 1)) notes.push(`A janela não aceitou ${size.width} × ${size.height}, e foi comparada com ${width} × ${height}.`);
    if (!quiet) notes.push('A janela não parou de mudar. O que se mexe pode aparecer como diferença.');
    if (full) notes.push('A janela tem elementos demais, e só os primeiros foram medidos.');
    return { png, size: { width, height }, looks: windowLooks(own(this.seen), toBitmap(nativeImage.createFromBuffer(png))), notes, top: 0 };
  }

  glance = async () => Buffer.from(await this.reader.glance(), 'base64');

  async controls(): Promise<Control[]> {
    const { width, height } = await this.look(false);
    const elements = own(this.seen);
    const top = Math.max(0, ...elements.map(({ layer }) => layer));
    // A dialog keeps what is behind it from being used.
    const isBlocked = elements.some(({ parent, layer, enabled }) => parent === -1 && layer < top && !enabled);
    const usable = elements.filter((element) => isControl(element) && !element.hidden && element.enabled && element.width > 0 && element.height > 0 && (!isBlocked || element.layer === top)).slice(0, 300);
    return Promise.all(
      usable.map(async (element): Promise<Control> => ({
        ...locatorOf(elements, element),
        kind: element.secret ? 'secret' : element.kind === 'combobox' ? 'select' : element.writable && (element.kind === 'edit' || element.kind === 'document') ? 'field' : 'press',
        value: element.secret ? '' : tidy(element.toggle >= 0 ? (element.toggle === 1 ? 'marcado' : 'desmarcado') : element.value, 200),
        options: element.kind === 'combobox' ? (await this.reader.options(element.id)).map((option) => tidy(option, 100)) : [],
        link: '',
        submits: false,
        near: element.x < width && element.y < height && element.x + element.width > 0 && element.y + element.height > 0,
      })),
    );
  }

  async text(): Promise<string> {
    await this.look(false);
    const elements = own(this.seen).filter(({ hidden }) => !hidden);
    return elements.map((element) => (element.kind === 'text' || !elements.some(({ parent }) => parent === element.id) ? `${textOf(elements, element)} ${element.value}` : '')).join(' ').slice(0, 20_000);
  }

  place = () => this.title;

  async watch(): Promise<void> {
    await this.reader.watch();
  }
  /** Lets the last thing the user did arrive. */
  async unwatch(): Promise<void> {
    await this.reader.unwatch();
  }

  close = () => this.reader.close();
}

/** The windows the user can choose from. */
export async function openWindows() {
  const reader = new WindowReader();
  try {
    return await reader.windows();
  } finally {
    reader.close();
  }
}
