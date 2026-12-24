import type { Box, Look } from '@tool/shared/look';
import type { Rect } from '@tool/shared/model';
import { boxesOf, inkOf, type Drawn } from '../compare/ink';
import { holds, nested } from '../compare/nested';
import type { Bitmap } from '../compare/picture';
import { roleOf } from './roles';
import type { Element } from './schema';

/** What Windows draws and no prototype has. */
const SKIPPED = new Set(['titlebar', 'scrollbar', 'thumb', 'separator', 'tooltip']);
/** What only holds other things. Its name, when it has one, is not written anywhere. */
const HOLDERS = new Set(['window', 'pane', 'list', 'menu', 'menubar', 'tabs', 'toolbar', 'tree', 'grid', 'table', 'custom', 'header', 'statusbar', 'group', 'calendar', 'document']);
const FIELDS = new Set(['edit', 'combobox', 'checkbox', 'radio', 'slider', 'spinner', 'progress']);

const right = ({ x, width }: Rect) => x + width;
const bottom = ({ y, height }: Rect) => y + height;
const areaOf = ({ width, height }: Rect) => width * height;
/** How much of the two is common to both, from 0 to 1. */
function likeness(a: Rect, b: Rect): number {
  const common = Math.max(0, Math.min(right(a), right(b)) - Math.max(a.x, b.x)) * Math.max(0, Math.min(bottom(a), bottom(b)) - Math.max(a.y, b.y));
  return common / (areaOf(a) + areaOf(b) - common || 1);
}
function cut(rect: Rect, limit: Rect): Rect | null {
  const [x, y] = [Math.max(rect.x, limit.x), Math.max(rect.y, limit.y)];
  const [width, height] = [Math.min(right(rect), right(limit)) - x, Math.min(bottom(rect), bottom(limit)) - y];
  return width >= 1 && height >= 1 ? { x, y, width, height } : null;
}
const shrink = ({ x, y, width, height }: Rect, by: number): Rect => (width > by * 4 && height > by * 4 ? { x: x + by, y: y + by, width: width - by * 2, height: height - by * 2 } : { x, y, width, height });

const boxOf = ({ background, borders, radius }: Drawn): Box => ({ background, picture: '', borders, radius: [radius, radius, radius, radius], shadow: '', outline: '' });

/** The round or square mark of something to tick, which comes before what is written. */
function markOf(bitmap: Bitmap, rect: Rect): Rect {
  const side = Math.min(rect.height, 24, rect.width);
  const [first] = [inkOf(bitmap, { ...rect, width: side })];
  if (!first) return { ...rect, width: Math.min(rect.width, 14) };
  // Ends at the first column with nothing, or what is written would be part of it.
  for (let width = 8; width <= side; width += 1) if (!inkOf(bitmap, { x: first.rect.x + width, y: rect.y, width: 2, height: rect.height })) return { ...first.rect, width: Math.min(width, first.rect.width) };
  return first.rect;
}

const told = ({ font }: Element): Pick<Look, 'told'> => (font ? { told: font } : {});

/** Letters are about half as wide as they are tall. A name that is much longer than what is drawn is of a picture. */
const isWritten = (text: string, { width, height, lines }: { width: number; height: number; lines: number }) => (width * lines) / ((height / Math.max(1, lines)) * text.length) > 0.28;

/**
 * What can be seen in a window, in the same terms as in a page. The program says what is written and
 * what each control is; the boxes, the colours and the exact place of the letters come from the picture.
 */
export function windowLooks(elements: Element[], bitmap: Bitmap): Look[] {
  const whole: Rect = { x: 0, y: 0, width: bitmap.width, height: bitmap.height };
  const { boxes, background } = boxesOf(bitmap);
  const common = { lines: 0, link: '', opacity: 1, font: null, parent: 0 };
  const looks: Look[] = [];
  const add = (look: Partial<Look> & Pick<Look, 'kind' | 'rect'>) => looks.push({ ...common, role: 'generic', name: '', text: '', state: '', box: null, ...look });

  const children = new Map<number, Element[]>();
  for (const element of elements) children.set(element.parent, [...(children.get(element.parent) ?? []), element]);
  const top = Math.max(0, ...elements.map(({ layer }) => layer));
  /** What another window of the program has over it cannot be seen. */
  const covers = elements.filter(({ layer, parent }) => layer > 0 && parent === -1);
  const drawn = new Map<Drawn, { role: string; name: string; state: string }>();
  const stateOf = ({ enabled, toggle, selected, expand, kind }: Element) => [enabled ? '' : 'desativado', toggle === 1 || (kind === 'radio' && selected) ? 'marcado' : '', selected && kind !== 'radio' ? 'selecionado' : '', expand === 1 ? 'aberto' : ''].filter(Boolean).join(', ');

  /** Returns whether anything of it is written, so that what is around does not say the same. */
  const visit = (element: Element, control: Element | null): boolean => {
    if (SKIPPED.has(element.kind) || element.hidden) return false;
    const rect = cut(element, whole);
    if (!rect || (element.layer < top && covers.some((cover) => cover.layer > element.layer && holds(cover, rect, 0)))) return false;
    const role = roleOf(element);
    const state = stateOf(element);
    const name = element.name.replace(/\s+/g, ' ').trim();
    const isMark = element.kind === 'checkbox' || element.kind === 'radio';

    if (FIELDS.has(element.kind)) {
      const inner = children.get(element.id) ?? [];
      const chosen = element.value || (element.kind === 'combobox' ? ((elements.find((other) => other.selected && other.kind === 'listitem' && isUnder(other, element)) ?? inner.find(({ kind }) => kind === 'text'))?.name ?? '') : '');
      const place = isMark ? markOf(bitmap, rect) : rect;
      const box = boxes.reduce<Drawn | null>((best, candidate) => (likeness(candidate.rect, place) > Math.max(0.8, best ? likeness(best.rect, place) : 0) ? candidate : best), null);
      if (box) drawn.set(box, { role: '', name: '', state: '' });
      const ink = isMark ? null : inkOf(bitmap, shrink(place, 3));
      add({ kind: 'field', role, name, text: isMark || element.kind === 'slider' || element.kind === 'progress' ? '' : element.secret ? (element.filled ? '••••' : '') : chosen || (ink ? name : ''), rect: place, state, box: box && !isMark ? boxOf(box) : null, ...told(element) });
      if (isMark && name) {
        const label = { x: right(place) + 1, y: rect.y, width: right(rect) - right(place) - 1, height: rect.height };
        const words = label.width > 4 ? inkOf(bitmap, label) : null;
        if (words) add({ kind: 'text', role: 'generic', text: name, rect: words.rect, lines: words.lines, ...told(element) });
      }
      return true;
    }
    if (element.kind === 'image') {
      add({ kind: 'image', role: 'image', name, rect });
      return true;
    }
    const isUsed = role !== 'generic' && !HOLDERS.has(element.kind);
    if (isUsed) {
      const box = boxes.find((candidate) => !drawn.has(candidate) && likeness(candidate.rect, rect) > 0.8);
      // Rows and items of a list look like any other box. Only what is used on its own is named after what it is.
      if (box) drawn.set(box, /^(button|link|tab|menuitem)$/.test(role) ? { role, name, state } : { role: 'generic', name: '', state: '' });
    }
    const of = isUsed ? element : control;
    let says = false;
    for (const child of children.get(element.id) ?? []) says = visit(child, of) || says;
    if (says || !name || HOLDERS.has(element.kind)) return says;
    const ink = inkOf(bitmap, isUsed ? shrink(rect, 3) : rect);
    if (!ink) return false;
    const owner = of ? { role: /^(button|link|tab|menuitem|heading)$/.test(roleOf(of)) ? roleOf(of) : 'generic', name: of.name.replace(/\s+/g, ' ').trim() } : { role, name: '' };
    if (isWritten(name, { ...ink.rect, lines: ink.lines })) add({ kind: 'text', ...owner, text: name, rect: ink.rect, lines: ink.lines, ...told(element) });
    else add({ kind: 'image', role: 'image', name, rect: ink.rect });
    return true;
  };
  const byId = new Map(elements.map((element) => [element.id, element]));
  const isUnder = (element: Element, other: Element) => {
    for (let above = byId.get(element.parent); above; above = byId.get(above.parent)) if (above === other) return true;
    return false;
  };
  for (const root of children.get(-1) ?? []) visit(root, null);

  // A picture has areas of one colour that are part of the drawing.
  const pictures = looks.filter(({ kind }) => kind === 'image').map(({ rect }) => rect);
  const fields = looks.filter(({ kind }) => kind === 'field').map(({ rect }) => rect);
  for (const box of boxes) {
    const known = drawn.get(box);
    if (known?.role === '' || pictures.some((rect) => holds(rect, box.rect)) || (!known && fields.some((rect) => holds(rect, box.rect)))) continue;
    add({ kind: 'box', rect: box.rect, box: boxOf(box), ...(known ?? {}) });
  }
  return nested([{ ...common, kind: 'page', role: 'document', name: '', text: '', rect: whole, parent: -1, state: '', box: { background, picture: '', borders: ['0', '0', '0', '0'], radius: [0, 0, 0, 0], shadow: '', outline: '' } }, ...looks]).looks;
}
