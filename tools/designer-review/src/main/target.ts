import type { Session } from 'electron';
import type { Size, StepAction } from '@tool/shared/model';
import { WebPage, type Capture, type PageOptions } from './browser/page';
import type { Control } from './browser/schema';
import { isSite } from './browser/sessions';

/**
 * Something that can be opened, driven and looked at. The review only knows this, so that programs
 * of Windows can come later beside the sites, driven by their accessibility tree.
 */
export interface Target {
  /** Goes to where the steps begin. */
  open(start: string): Promise<void>;
  /** Does one step. Returns how the element was found, or null when there was none to find. */
  act(step: StepAction): Promise<'name' | 'text' | 'path' | 'place' | null>;
  /** The picture and everything that can be seen on it. */
  capture(): Promise<Capture>;
  /** What is on the screen right now, without moving anything. */
  glance(): Promise<Buffer>;
  /** What a person could use. */
  controls(): Promise<Control[]>;
  text(): Promise<string>;
  /** Where it is, in a form that `open` takes. */
  place(): string;
  close(): void;
}

class SiteTarget implements Target {
  constructor(private readonly page: WebPage) {}
  open = (start: string) => this.page.goTo(start);
  act = (step: StepAction) => this.page.act(step);
  capture = () => this.page.capture();
  glance = () => this.page.glance();
  controls = () => this.page.controls();
  text = () => this.page.text();
  place = () => this.page.url;
  close = () => this.page.close();
}

/** A page that is already open. */
export const targetOf = (page: WebPage): Target => new SiteTarget(page);

export async function openSite(session: Session, size: Size, options: Partial<PageOptions> = {}): Promise<Target> {
  return targetOf(await WebPage.open({ session, size, allows: isSite, ...options }));
}
