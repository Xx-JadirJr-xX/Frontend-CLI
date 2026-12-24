import { BrowserWindow, nativeImage, screen, type Session } from 'electron';
import { z } from 'zod';
import type { Look } from '@tool/shared/look';
import type { Locator, Size, Step, StepAction } from '@tool/shared/model';
import { labelOf } from '@tool/shared/steps';
import { controls, located, measurement, recorded, type Control, type Recorded } from './schema';
import script from './scripts/look.js?raw';

const WORLD = 'designer-review';
const LOAD_LIMIT = 30_000;
const FIND_LIMIT = 10_000;
/** The slowest thing a page is asked is to draw itself whole. */
const ANSWER_LIMIT = 45_000;
/** A longer picture does not fit where Chromium draws it. */
export const MAX_HEIGHT = 16_000;

export interface Capture {
  png: Buffer;
  size: Size;
  looks: Look[];
  notes: string[];
  /** How far down the page was scrolled. The picture and the measures are always from the top of the page. */
  top: number;
}

export interface PageOptions {
  session: Session;
  size: Size;
  /**
   * How many pixels are drawn for each one of the screen. The capture always comes back in the size of
   * the screen, but letters made smaller are smoother than letters drawn small, so both sides use the same.
   */
  scale?: number;
  /** A window for the user, in place of one that nobody sees. */
  visible?: { title: string; onClosed: () => void };
  /** Follows what the user does. */
  onRecorded?: (step: Recorded) => void;
  /** Where the page may go. */
  allows: (url: string) => boolean;
  signal?: AbortSignal;
}

const KEYS: Record<string, { code: string; windowsVirtualKeyCode: number; text?: string }> = {
  Enter: { code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' },
  Escape: { code: 'Escape', windowsVirtualKeyCode: 27 },
  Tab: { code: 'Tab', windowsVirtualKeyCode: 9 },
  ArrowDown: { code: 'ArrowDown', windowsVirtualKeyCode: 40 },
  ArrowUp: { code: 'ArrowUp', windowsVirtualKeyCode: 38 },
  Backspace: { code: 'Backspace', windowsVirtualKeyCode: 8 },
};

/** Nothing that is still moving, and no blinking cursor. */
const STILL = `*, *::before, *::after { transition: none !important; caret-color: transparent !important; scroll-behavior: auto !important; ${
  // Chromium rounds the width of each letter on Linux, and the text comes out unlike the one of a prototype drawn anywhere else.
  process.platform === 'linux' ? 'text-rendering: geometricPrecision !important; ' : ''
}}`;
/** In a page many times longer, Chromium never finishes even a piece of the picture. */
const CUT = `html, body { max-height: ${MAX_HEIGHT}px !important; overflow: hidden !important; }`;

/**
 * Someone else's page in a window of its own, driven through Chromium's debugging protocol. It has
 * no Node, no permissions and no downloads, and does not see the scripts that look at it.
 */
export class WebPage {
  private readonly window: BrowserWindow;
  /** What the page complained about, for the notes. */
  readonly complaints = new Set<string>();
  private closed = false;
  /** The state depends on where the page is scrolled to, such as what is under the mouse. */
  private staysInPlace = false;
  /** What the steps left the mouse over. */
  private under: Locator | null = null;
  /** How much smaller than its real size the page is being shown. */
  private shrink = 1;

  private constructor(private readonly options: PageOptions) {
    const { session, size, visible } = options;
    const room = screen.getPrimaryDisplay().workAreaSize;
    this.window = new BrowserWindow({
      show: false,
      ...(visible ? { width: Math.min(size.width, room.width), height: Math.min(size.height, room.height - 40), title: visible.title, autoHideMenuBar: true } : size),
      useContentSize: true,
      // The page is drawn even though there is no window to be seen. A hidden window is slowed down to one frame each second.
      webPreferences: { session, offscreen: !visible, sandbox: true, contextIsolation: true, nodeIntegration: false, webviewTag: false, webSecurity: true, backgroundThrottling: false, enableBlinkFeatures: 'ComputedAccessibilityInfo', navigateOnDragDrop: false },
    });
    const { webContents } = this.window;
    webContents.setAudioMuted(true);
    // What would open another window goes on in this one, so the steps can follow it.
    webContents.setWindowOpenHandler(({ url }) => {
      if (options.allows(url)) setImmediate(() => void this.goTo(url).catch(() => {}));
      return { action: 'deny' };
    });
    webContents.on('will-frame-navigate', (event) => {
      if (event.isMainFrame && !options.allows(event.url)) event.preventDefault();
    });
    // "Do you want to leave this page?" would hold everything back.
    webContents.on('will-prevent-unload', (event) => event.preventDefault());
    this.window.on('page-title-updated', (event) => visible && event.preventDefault());
    this.window.on('closed', () => {
      if (!this.closed) visible?.onClosed();
      this.closed = true;
    });
  }

  static async open(options: PageOptions): Promise<WebPage> {
    options.signal?.throwIfAborted();
    const page = new WebPage(options);
    try {
      await page.prepare();
      return page;
    } catch (error) {
      page.close();
      throw error;
    }
  }

  private async prepare(): Promise<void> {
    const { visible, onRecorded } = this.options;
    const { webContents } = this.window;
    // The protocol does not answer in a window that never loaded anything.
    await this.waitFor(webContents.loadURL('about:blank'), ANSWER_LIMIT, () => {});
    webContents.debugger.attach('1.3');
    webContents.debugger.on('message', (_event, method, params) => this.onMessage(method, params));
    await this.send('Page.enable');
    await this.send('Runtime.enable');
    // Otherwise Chromium builds the whole tree again for each role that is asked, which takes half a minute on a big page.
    await this.send('Accessibility.enable');
    if (onRecorded) await this.send('Runtime.addBinding', { name: 'reportStep', executionContextName: WORLD });
    await this.send('Page.addScriptToEvaluateOnNewDocument', { worldName: WORLD, source: `${script}${onRecorded ? ';if (window === top) review.record(reportStep);' : ''}` });
    if (visible) {
      await this.fitWindow();
      this.window.show();
    } else {
      await this.exactSize();
      await this.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
      await this.send('Emulation.setFocusEmulationEnabled', { enabled: true });
    }
  }

  /** The same size as the captures, made smaller when the screen of the user has no room for it. */
  private async fitWindow(): Promise<void> {
    const { size } = this.options;
    const [width = size.width, height = size.height] = this.window.getContentSize();
    await this.send('Emulation.setScrollbarsHidden', { hidden: false });
    this.shrink = Math.min(1, width / size.width, height / size.height);
    await this.send('Emulation.setDeviceMetricsOverride', { ...size, deviceScaleFactor: 0, mobile: false, scale: this.shrink });
  }

  private async exactSize(): Promise<void> {
    await this.send('Emulation.setDeviceMetricsOverride', { ...this.options.size, deviceScaleFactor: this.options.scale ?? 1, mobile: false });
    await this.send('Emulation.setScrollbarsHidden', { hidden: true });
    this.shrink = 1;
  }

  private onMessage(method: string, params: Record<string, unknown>): void {
    if (method === 'Page.javascriptDialogOpening' && !this.options.visible) {
      const { type, message } = params as { type: string; message: string };
      this.complaints.add(`A página mostrou um aviso: "${String(message).slice(0, 200)}"${type === 'alert' ? '' : '. A resposta foi "Cancelar"'}`);
      void this.send('Page.handleJavaScriptDialog', { accept: type === 'alert' || type === 'beforeunload' }).catch(() => {});
    } else if (method === 'Runtime.bindingCalled') {
      try {
        this.options.onRecorded?.(recorded.parse(JSON.parse(String(params.payload))));
      } catch {
        // Not something the script of this tool sends.
      }
    } else if (method === 'Runtime.consoleAPICalled' && params.type === 'warning') {
      const text = (params.args as { value?: unknown }[])[0]?.value;
      if (typeof text === 'string' && text.startsWith('[prototype] ') && this.complaints.size < 20) this.complaints.add(text.slice(12, 400));
    } else if (method === 'Runtime.exceptionThrown' && this.complaints.size < 20) {
      const { exceptionDetails: details } = params as { exceptionDetails: { text?: string; exception?: { description?: string } } };
      this.complaints.add(`Erro na página: ${(details.exception?.description ?? details.text ?? '').split('\n')[0]!.slice(0, 300)}`);
    }
  }

  /** Waits, but gives up when the user stops. Past the limit goes on with `late`. */
  private async waitFor<T>(work: Promise<T>, limit: number, late: () => T): Promise<T> {
    const { signal } = this.options;
    signal?.throwIfAborted();
    const { promise, resolve, reject } = Promise.withResolvers<T>();
    const stop = () => reject(signal!.reason as Error);
    const timer = setTimeout(() => {
      try {
        resolve(late());
      } catch (error) {
        reject(error as Error);
      }
    }, limit);
    signal?.addEventListener('abort', stop, { once: true });
    work.then(resolve, reject);
    try {
      return await promise;
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', stop);
    }
  }

  /** A page can keep the protocol waiting for good, so there is always a way out. */
  private async send<T>(method: string, params?: object): Promise<T> {
    this.options.signal?.throwIfAborted();
    if (this.closed) throw new Error('A janela foi fechada.');
    return this.waitFor(this.window.webContents.debugger.sendCommand(method, params) as Promise<T>, ANSWER_LIMIT, () => {
      throw new Error('A página parou de responder.');
    });
  }

  /** Puts a style on top of the ones of the page. Returns the key that removes it. */
  private async style(css: string): Promise<string> {
    return this.waitFor(this.window.webContents.insertCSS(css, { cssOrigin: 'user' }), ANSWER_LIMIT, () => {
      throw new Error('A página parou de responder.');
    });
  }

  /** Runs one of the functions of the page script. Tries again when the page changes right then. */
  private async call<T>(schema: z.ZodType<T>, name: string, ...args: unknown[]): Promise<T> {
    for (let attempt = 0; ; attempt += 1) {
      try {
        const { frameTree } = await this.send<{ frameTree: { frame: { id: string } } }>('Page.getFrameTree');
        const { executionContextId } = await this.send<{ executionContextId: number }>('Page.createIsolatedWorld', { frameId: frameTree.frame.id, worldName: WORLD });
        const { result, exceptionDetails } = await this.send<{ result: { value?: unknown }; exceptionDetails?: { exception?: { description?: string } } }>('Runtime.evaluate', {
          // An error page of Chromium never ran the script.
          expression: `globalThis.review || (() => { ${script} })(); review.${name}(${args.map((arg) => JSON.stringify(arg) ?? 'undefined').join(', ')})`,
          contextId: executionContextId,
          awaitPromise: true,
          returnByValue: true,
        });
        if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? 'O script da página falhou.');
        return schema.parse(result.value);
      } catch (error) {
        const isGone = error instanceof Error && /context|navigated|No frame|closed/i.test(error.message);
        if (!isGone || attempt === 4 || this.closed) throw error;
        await this.pause(200);
      }
    }
  }

  async pause(ms: number): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve, ms));
    this.options.signal?.throwIfAborted();
  }

  get url(): string {
    return this.window.webContents.getURL();
  }

  async goTo(url: string): Promise<void> {
    if (!this.options.allows(url)) throw new Error(`Este endereço não pode ser aberto aqui: ${url.slice(0, 200)}`);
    const load = this.window.webContents.loadURL(url).catch((error: Error & { code?: string; errno?: number }) => {
      // The page went somewhere else by itself before it finished.
      if (error.errno === -3) return;
      throw new Error(`Não foi possível abrir ${url.slice(0, 200)}. Confira se o servidor está rodando. (${error.code ?? error.message})`);
    });
    // A page that keeps loading something is looked at as it is.
    await this.waitFor(load, LOAD_LIMIT, () => {});
    await this.settle();
  }

  async settle(limit = 8000): Promise<boolean> {
    return this.call(z.boolean(), 'settle', limit);
  }

  async text(): Promise<string> {
    return this.call(z.string().max(20_000), 'text');
  }

  async controls(): Promise<Control[]> {
    return this.call(controls, 'controls');
  }

  async locate(locator: Locator, limit = FIND_LIMIT) {
    const end = Date.now() + limit;
    for (;;) {
      const place = await this.call(located.nullable(), 'locate', locator);
      // Something in front may be on its way out.
      if (place && (!place.covered || Date.now() >= end)) return place;
      if (Date.now() >= end) throw new Error(`Não encontrei "${labelOf(locator)}" na página.`);
      await this.pause(200);
    }
  }

  private async mouse(type: string, { x, y }: { x: number; y: number }, button: 'none' | 'left' = 'left') {
    // The protocol measures from the corner of the window, as it is shown, and not in the page.
    await this.send('Input.dispatchMouseEvent', { type, x: x * this.shrink, y: y * this.shrink, button, buttons: type === 'mousePressed' ? 1 : 0, clickCount: button === 'none' ? 0 : 1 });
  }

  private async press(key: string): Promise<void> {
    const known = KEYS[key];
    if (!known) throw new Error(`Tecla desconhecida: ${key}`);
    await this.send('Input.dispatchKeyEvent', { type: known.text ? 'keyDown' : 'rawKeyDown', key, ...known });
    await this.send('Input.dispatchKeyEvent', { type: 'keyUp', key, code: known.code, windowsVirtualKeyCode: known.windowsVirtualKeyCode });
  }

  /** Does what a person would do, with real events of mouse and keyboard. Returns how the element was found. */
  async act(step: StepAction | Step): Promise<'name' | 'text' | 'path' | 'place' | null> {
    let by: 'name' | 'text' | 'path' | 'place' | null = null;
    if (step.do !== 'wait') {
      this.staysInPlace = step.do === 'hover' || step.do === 'scroll';
      this.under = step.do === 'hover' ? step.on : null;
    }
    switch (step.do) {
      case 'open':
        await this.goTo(step.url);
        break;
      case 'click':
      case 'hover': {
        const place = await this.locate(step.on);
        if (place.covered && step.do === 'click') throw new Error(`"${labelOf(step.on)}" está atrás de outro elemento.`);
        by = place.by;
        await this.mouse('mouseMoved', place, 'none');
        if (step.do === 'click') {
          await this.mouse('mousePressed', place);
          await this.mouse('mouseReleased', place);
        }
        break;
      }
      case 'focus':
        ({ by } = await this.locate(step.on));
        // The outline of the keyboard only shows after a key.
        await this.press('Tab');
        await this.locate(step.on);
        if (!(await this.call(z.boolean(), 'focus', false))) throw new Error(`"${labelOf(step.on)}" não recebe o foco.`);
        break;
      case 'type':
        ({ by } = await this.locate(step.on));
        if (!(await this.call(z.boolean(), 'focus', true))) throw new Error(`"${labelOf(step.on)}" não aceita texto.`);
        if (step.text) await this.send('Input.insertText', { text: step.text });
        else await this.press('Backspace');
        break;
      case 'select':
        ({ by } = await this.locate(step.on));
        if (!(await this.call(z.boolean(), 'choose', step.value))) throw new Error(`"${labelOf(step.on)}" não tem a opção "${step.value}".`);
        break;
      case 'press':
        await this.press(step.key);
        break;
      case 'scroll':
        await this.mouse('mouseMoved', { x: 5, y: 5 }, 'none');
        await this.send('Runtime.evaluate', { expression: `scrollTo({ top: ${Number(step.y)}, behavior: 'instant' })` });
        break;
      case 'wait': {
        const end = Date.now() + step.seconds * 1000;
        while (Date.now() < end) {
          if (step.text && (await this.text()).includes(step.text)) break;
          await this.pause(Math.min(200, Math.max(1, end - Date.now())));
        }
        if (step.text && !(await this.text()).includes(step.text)) throw new Error(`O texto "${step.text}" não apareceu em ${step.seconds} s.`);
        break;
      }
    }
    // Gives a navigation the time to begin.
    await this.pause(50);
    await this.settle();
    return by;
  }

  /** What is no longer there is left as it is. */
  private async pointAgain(under: Locator): Promise<void> {
    const place = await this.call(located.nullable(), 'locate', under);
    if (place) await this.mouse('mouseMoved', place, 'none');
    await this.settle(4000);
  }

  /** The whole page as it is: the picture and everything on it. `inPlace` leaves it scrolled to where the steps left it. */
  async capture(inPlace = false): Promise<Capture> {
    const { webContents } = this.window;
    const css: string[] = [];
    try {
      if (this.options.visible) {
        // The mouse of the user, which may be passing over the window, would undo what the steps did.
        this.window.setIgnoreMouseEvents(true);
        await this.exactSize();
      }
      const quiet = await this.settle();
      await this.call(z.unknown(), 'wake');
      await this.settle(4000);
      const under = this.options.visible ? this.under : null;
      if (under) await this.pointAgain(under);
      css.push(await this.style(STILL));
      await this.call(z.unknown(), 'freeze');
      if (!this.staysInPlace && !inPlace) await this.call(z.unknown(), 'toTop');
      const top = await this.call(z.number(), 'top');
      const look = async () => {
        const measures = await this.call(measurement, 'measure');
        const height = Math.min(MAX_HEIGHT, Math.ceil(measures.size.height));
        if (measures.size.height > MAX_HEIGHT) css.push(await this.style(CUT));
        const { data } = await this.send<{ data: string }>('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: { x: 0, y: 0, width: this.options.size.width, height, scale: 1 } });
        return { ...measures, height, data };
      };
      let seen = await look();
      // Windows may tell the page that the mouse left at any moment, so what was seen only counts if it is still there.
      let isUnder = !under || (await this.call(z.boolean(), 'isUnder'));
      for (let left = 4; under && !isUnder && left > 0; left -= 1) {
        await this.pointAgain(under);
        await this.call(z.unknown(), 'freeze');
        seen = await look();
        isUnder = await this.call(z.boolean(), 'isUnder');
      }
      const { size, looks, full, height, data } = seen;
      const notes = [...this.complaints];
      if (!isUnder) notes.push(`O mouse não ficou sobre "${labelOf(under!)}", então a aparência dele pode não ser a certa. Compare de novo.`);
      if (!quiet) notes.push('A página não parou de mudar. O que se mexe pode aparecer como diferença.');
      if (full) notes.push('A página tem elementos demais, e só os primeiros foram medidos.');
      if (size.height > MAX_HEIGHT) notes.push(`A página é mais alta que ${MAX_HEIGHT} px, e a imagem só tem o começo.`);
      const drawn = { width: this.options.size.width, height };
      const png = Buffer.from(data, 'base64');
      return { png: (this.options.scale ?? 1) === 1 ? png : nativeImage.createFromBuffer(png).resize({ ...drawn, quality: 'best' }).toPNG(), size: drawn, looks, notes, top };
    } finally {
      // Who stopped is about to close this window, and a page that is stuck would keep them waiting.
      if (!this.options.signal?.aborted) {
        for (const key of css) await this.waitFor(webContents.removeInsertedCSS(key), ANSWER_LIMIT, () => {}).catch(() => {});
        if (this.options.visible && !this.closed) {
          this.window.setIgnoreMouseEvents(false);
          await this.fitWindow().catch(() => {});
        }
      }
    }
  }

  /** What is in the window, without touching the page. For the AI to see where it is. */
  async glance(): Promise<Buffer> {
    const { data } = await this.send<{ data: string }>('Page.captureScreenshot', { format: 'png' });
    return Buffer.from(data, 'base64');
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    this.window.destroy();
  }
}
