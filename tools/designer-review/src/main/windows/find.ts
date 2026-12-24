import type { Locator } from '@tool/shared/model';
import { textLikeness } from '../compare/match';
import { isControl, roleOf } from './roles';
import type { Element, OpenWindow } from './schema';

export const tidy = (text: string, size = 300) => text.replace(/\s+/g, ' ').trim().slice(0, size);
const middle = ({ x, y, width, height }: Element) => ({ x: x + width / 2, y: y + height / 2 });
const isOut = ({ kind, hidden, width, height }: Element) => hidden || width < 1 || height < 1 || kind === 'titlebar' || kind === 'scrollbar' || kind === 'thumb';

/** What is inside the title bar belongs to Windows. */
export function own(elements: Element[]): Element[] {
  const out = new Set<number>();
  return elements.filter((element) => {
    if (element.kind === 'titlebar' || out.has(element.parent)) out.add(element.id);
    return !out.has(element.id);
  });
}

/** What is written in a control, by itself or by what is inside of it. */
export function textOf(elements: Element[], element: Element): string {
  const inside = new Set([element.id]);
  const words: string[] = [];
  for (const other of elements) {
    if (!inside.has(other.parent) || other.id === element.id) continue;
    inside.add(other.id);
    if (other.kind === 'text') words.push(other.name);
  }
  return tidy(words.join(' ') || element.name, 100);
}

export const locatorOf = (elements: Element[], element: Element): Locator => ({ role: roleOf(element), name: tidy(element.name), text: textOf(elements, element), path: element.path, ...middle(element) });

/** Finds again what a step was made on. The same ways as on a page, and in the same order. */
export function findElement(all: Element[], { role, name, text, path, x, y }: Locator): { element: Element; by: 'name' | 'text' | 'path' | 'place' } | null {
  const elements = own(all).filter((element) => !isOut(element));
  const nearest = (list: Element[]) => {
    const same = list.find((element) => element.path === path);
    const far = (element: Element) => Math.hypot(middle(element).x - x, middle(element).y - y);
    return same ?? list.reduce((best, element) => (far(element) < far(best) ? element : best));
  };
  /** What is on top hides what is behind: with a dialog open, the button is the one of the dialog. */
  const topmost = (list: Element[]) => {
    const top = Math.max(...list.map(({ layer }) => layer));
    return list.filter(({ layer }) => layer === top);
  };
  if (name && role !== 'generic') {
    const list = elements.filter((element) => roleOf(element) === role && tidy(element.name) === name);
    if (list.length) return { element: nearest(topmost(list)), by: 'name' };
  }
  const wanted = text || name;
  if (wanted) {
    const list = elements.filter((element) => tidy(element.name) === wanted || (isControl(element) && textOf(elements, element) === wanted));
    const used = list.filter(isControl);
    if (list.length) return { element: nearest(topmost(used.length ? used : list)), by: 'text' };
  }
  const placed = elements.find((element) => element.path === path && roleOf(element) === role);
  if (placed && path) return { element: placed, by: 'path' };
  if (name || text) return null;
  const under = elements.filter((element) => x >= element.x && y >= element.y && x <= element.x + element.width && y <= element.y + element.height);
  // The smallest one there is the last one in.
  const smallest = topmost(under.length ? under : elements.slice(0, 1)).reduce<Element | null>((best, element) => (!best || element.width * element.height <= best.width * best.height ? element : best), null);
  return under.length && smallest ? { element: smallest, by: 'place' } : null;
}

/** The window of a program, among those that are open. The title may have changed, as with the name of a document. */
export function findWindow(windows: OpenWindow[], program: string, title: string): OpenWindow | null {
  const mine = windows.filter((window) => window.program.toLowerCase() === program.toLowerCase());
  const likeness = (window: OpenWindow) => (window.title === title ? 2 : textLikeness(window.title, title));
  const best = mine.reduce<OpenWindow | null>((found, window) => (!found || likeness(window) > likeness(found) ? window : found), null);
  if (best && mine.some((window) => window !== best && window.title === best.title)) throw new Error(`Há mais de uma janela “${best.title}” aberta. Escolha a aplicação de novo em Protótipo e aplicação, ou feche as outras.`);
  return best;
}
