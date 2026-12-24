import type { Session } from 'electron';
import type { Board, Reference, Size } from '@tool/shared/model';
import { WebPage, type PageOptions } from '../browser/page';
import { isSite, prototypeSession, siteSession } from '../browser/sessions';
import { addressOf, pathOf, SCHEME, serve, type Served } from './serve';

/** Shown to someone who has to judge what they are looking at. */
const some = (names: Set<string>) => [...names].slice(0, 5).join(', ') + (names.size > 5 ? ` e mais ${names.size - 5}` : '');

/** The prototype, ready to be shown. Every board opens in a window of its own, over the same files. */
export class ReferenceView {
  private readonly session: Session;
  private served: Served | null;
  /** The `support.js` that came along did not work. */
  private ownSupport = false;

  constructor(
    private readonly reference: Reference,
    private readonly folder: string,
    private readonly signal?: AbortSignal,
    /** Of the review, when the prototype may be a site the user signed in to. */
    projectId?: string,
  ) {
    this.session = reference.kind === 'site' && projectId ? siteSession(projectId, 'reference') : prototypeSession();
    this.served = reference.kind === 'site' ? null : this.start();
  }

  private start(): Served {
    return serve(this.session, this.folder, { online: this.reference.online, ownSupport: this.ownSupport });
  }

  /** Opens a board and waits for it to be drawn. */
  async open(board: Board, size: Size, more: Pick<PageOptions, 'visible' | 'onRecorded'> = {}): Promise<WebPage> {
    const allows = (url: string) => (this.served ? url.startsWith(`${SCHEME}:`) || url.startsWith('data:text/html') : isSite(url));
    const page = await WebPage.open({ session: this.session, size, scale: board.kind === 'image' ? board.scale : 1, allows, signal: this.signal, ...more });
    try {
      if (board.kind === 'image') {
        const { width, height } = board;
        await page.goTo(`data:text/html,${encodeURIComponent(`<body style="margin:0"><img src="${addressOf(board.id)}" width="${width}" height="${height}" style="display:block">`)}`);
        return page;
      }
      await page.goTo(addressOf(board.id));
      if (this.reference.kind === 'canvas' && !this.ownSupport && /\{\{\s*[$\w.]+\s*\}\}/.test(await page.text())) {
        this.ownSupport = true;
        this.served?.stop();
        this.served = this.start();
        page.close();
        return this.open(board, size, more);
      }
      return page;
    } catch (error) {
      page.close();
      throw error;
    }
  }

  /** The board a link of the prototype leads to. */
  boardOf(link: string): Board | null {
    const id = this.served ? pathOf(link) : link;
    return this.reference.boards.find((board) => board.id === id) ?? null;
  }

  /** What went wrong while showing it. */
  notes(): string[] {
    if (!this.served) return [];
    const { blocked, missing } = this.served;
    return [
      ...(this.ownSupport ? ['O support.js que veio no protótipo não montou as telas. Foi usado o desta ferramenta.'] : []),
      ...(blocked.size ? [`O protótipo tentou usar a internet (${some(blocked)}) e não pôde. Se isso fizer falta, libere em Protótipo e aplicação.`] : []),
      ...(missing.size ? [`Arquivos que o protótipo pede e não vieram: ${some(missing)}.`] : []),
    ];
  }

  close(): void {
    this.served?.stop();
  }
}

/**
 * The size of a page that does not declare one. A screen with a fixed size keeps it whatever the
 * window has; a page that follows the window goes on with the usual one.
 */
export async function fixedSize(view: ReferenceView, board: Board): Promise<Size | null> {
  const sizeIn = async (width: number) => {
    const page = await view.open(board, { width, height: 900 });
    try {
      const { looks } = await page.capture();
      // Boxes right on the page. Only one of them, in the corner, is a screen.
      const [first, ...others] = looks.filter(({ parent }) => parent === 0);
      return first?.kind === 'box' && !others.length && first.rect.x < 1 && first.rect.y < 1 ? first.rect : null;
    } finally {
      page.close();
    }
  };
  const [wide, narrow] = [await sizeIn(1440), await sizeIn(1000)];
  const isFixed = wide && narrow && Math.abs(wide.width - narrow.width) < 1 && Math.abs(wide.height - narrow.height) < 1 && wide.width >= 200 && wide.height >= 200;
  return isFixed ? { width: Math.round(wide.width), height: Math.round(wide.height) } : null;
}
