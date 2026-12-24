import type { Look } from '@tool/shared/look';
import type { Rect } from '@tool/shared/model';
import { sameColor } from './colors';
import { compareLooks, type Difference } from './differences';
import { hexOf, inkOf, mainColor, type Ink } from './ink';
import { holds, nested } from './nested';
import { distance, normal, type Pairs } from './match';
import { comparePictures, crop, type Bitmap } from './picture';
import { px, subjectOf, weight } from './words';

/** Each program puts its letters a little to one side. */
const NEAR = 2.5;
/** Letters get their colour from soft edges, which every program makes in its own way. */
const INK_TOLERANCE = 40;
const FILL_TOLERANCE = 12;

const grown = ({ x, y, width, height }: Rect, by: number): Rect => ({ x: x - by, y: y - by, width: width + by * 2, height: height + by * 2 });
const moved = (rect: Rect, { x, y }: { x: number; y: number }): Rect => ({ ...rect, x: rect.x + x, y: rect.y + y });

const parts = (color: string) => [1, 3, 5, 7].map((at) => (at === 7 && color.length < 9 ? 255 : parseInt(color.slice(at, at + 2), 16)));
/** What is seen when a colour lets another one through. */
function over(color: string, behind: string): string {
  const [front, back] = [parts(color), parts(behind)];
  const share = front[3]! / 255;
  return `#${[0, 1, 2].map((at) => Math.round(front[at]! * share + back[at]! * (1 - share)).toString(16).padStart(2, '0')).join('').toUpperCase()}`;
}

/**
 * The prototype as a picture shows it: solid colours, texts that end where the letters do, and each
 * thing inside of the box that is around it. `places` tells where each one was in the list.
 */
export function asSeen(looks: Look[], bitmap: Bitmap): { looks: Look[]; places: number[] } {
  const behind: string[] = [];
  const seen = looks.map((look): Look => {
    const around = behind[look.parent] ?? '#FFFFFF';
    const background = look.box ? over(look.box.background, around) : around;
    behind.push(background);
    const ink = look.kind === 'text' ? inkOf(bitmap, look.rect) : null;
    const borders = look.box?.borders.map((side) => (side === '0' ? side : `${side.split(' ')[0]} ${over(side.split(' ')[1]!, background)}`));
    return { ...look, ...(look.box && { box: { ...look.box, background, borders: borders! } }), ...(ink && { rect: ink.rect }) };
  });
  // A box as big as the page is the page: a window has nothing between itself and what it shows.
  const [page] = seen;
  const isCover = ({ kind, role, rect, box }: Look) => kind === 'box' && role === 'generic' && !box?.picture && rect.x < 1 && rect.y < 1 && rect.width > page!.rect.width - 2 && rect.height > page!.rect.height - 2;
  const kept = seen.flatMap((look, at) => (at && isCover(look) ? [] : [at]));
  const cover = seen.findLast(isCover);
  const arranged = nested(kept.map((at) => (at === 0 && cover ? { ...page!, box: { ...page!.box!, background: cover.box!.background } } : seen[at]!)));
  return { looks: arranged.looks, places: arranged.places.map((at) => kept[at]!) };
}

interface Side {
  looks: Look[];
  bitmap: Bitmap;
}

/**
 * Compares a prototype with a window. The window tells what is written and where its controls are, and
 * the rest is measured in both pictures the same way, so what one program smooths counts for both.
 */
export function compareWindow(reference: Side, target: Side): { differences: Difference[]; pairs: Pairs } {
  const { looks: mine, places } = asSeen(reference.looks, reference.bitmap);
  const sides = { reference: { looks: mine, bitmap: reference.bitmap }, target };
  const { differences, pairs } = compareLooks(mine, target.looks, { near: NEAR, fromPicture: true, isThere: (side, at, pairs) => isDrawn(sides, side, at, pairs) });
  const known = new Map<string, number>();
  const tell = (a: number, b: number, property: Difference['property'], severity: Difference['severity'], text: string, expected: string | null, actual: string | null) => {
    const look = mine[a]!;
    const base = `${property}|r|${look.kind}|${look.role}|${normal(look.text || look.name).slice(0, 80)}`;
    const count = known.get(base) ?? 0;
    known.set(base, count + 1);
    differences.push({ key: `${base}|${count}`, property, severity, subject: subjectOf(mine, a), text, expected, actual, reference: look.rect, target: target.looks[b]!.rect });
  };

  for (const [a, b] of pairs) {
    const [look, other] = [reference.looks[places[a]!]!, target.looks[b]!];
    if (!look.font || (look.kind !== 'text' && look.kind !== 'field')) continue;
    const [from, to] = [inkOf(reference.bitmap, look.kind === 'field' ? grown(look.rect, -3) : look.rect), inkOf(target.bitmap, look.kind === 'field' ? grown(other.rect, -3) : grown(other.rect, 1))];
    if (!from || !to) continue;
    if (!sameColor(from.color, to.color, INK_TOLERANCE)) tell(a, b, 'color', 'medium', `A cor do texto é cerca de ${to.color} no lugar de ${over(look.font.color, from.background)}`, over(look.font.color, from.background), to.color);
    // Other words have other sizes, whatever the font.
    if (!look.text || look.text !== other.text) continue;
    for (const [property, text, expected, actual] of other.told ? toldDifferences(look, other) : inkDifferences(look, from, to)) tell(a, b, property, property === 'font-size' ? 'medium' : 'low', text, expected, actual);
  }

  for (const [at, look] of mine.entries()) {
    if (look.kind !== 'image' || pairs.has(at)) continue;
    const change = drawingChange(sides, at, pairs);
    if (change === null || change <= 0.35) continue;
    const base = `image|r|${look.role}|${normal(look.name).slice(0, 80)}`;
    const count = known.get(base) ?? 0;
    known.set(base, count + 1);
    differences.push({ key: `${base}|${count}`, property: 'image', severity: 'medium', subject: subjectOf(mine, at), text: `O desenho é diferente em ${Math.round(change * 100)}% da área`, expected: null, actual: null, reference: look.rect, target: placeOf(mine, target.looks, at, pairs) });
  }
  return { differences, pairs: new Map([...pairs].map(([a, b]) => [places[a]!, b])) };
}

type Told = [property: 'font-size' | 'font-weight' | 'font-family' | 'font-style', text: string, expected: string | null, actual: string | null];

/** The program itself told its font. */
function toldDifferences({ font }: Look, { told }: Look): Told[] {
  const found: Told[] = [];
  if (!font || !told) return found;
  if (Math.abs(font.fontSize - told.size) > 0.7) found.push(['font-size', `A fonte tem ${px(told.size)} no lugar de ${px(font.fontSize)}`, px(font.fontSize), px(told.size)]);
  if (told.weight && Math.abs(font.fontWeight - told.weight) >= 100) found.push(['font-weight', `O peso da fonte é ${weight(told.weight)} no lugar de ${weight(font.fontWeight)}`, weight(font.fontWeight), weight(told.weight)]);
  if (font.fontFamily.toLowerCase() !== told.family.toLowerCase()) found.push(['font-family', `A fonte é ${told.family} no lugar de ${font.fontFamily}`, font.fontFamily, told.family]);
  if (font.italic !== told.italic) found.push(['font-style', told.italic ? 'O texto está em itálico' : 'O texto deveria estar em itálico', null, null]);
  return found;
}

/** The same words, drawn on both sides: larger, thicker or with other proportions. */
function inkDifferences({ font }: Look, from: Ink, to: Ink): Told[] {
  if (!font || from.lines !== to.lines) return [];
  const [wide, tall] = [to.rect.width / from.rect.width, to.rect.height / from.rect.height];
  const thickness = to.amount / from.amount / (wide * tall);
  const isOther = thickness > 1.2 || thickness < 0.83;
  const found: Told[] = [];
  // Thicker letters are wider as well, and then only the height says something about the size.
  if (Math.abs(wide - 1) > 0.05 && wide > 1 === tall > 1 && Math.abs(to.rect.height - from.rect.height) >= (isOther ? 2 : 1)) {
    const size = Math.round(font.fontSize * wide);
    if (size !== Math.round(font.fontSize)) found.push(['font-size', `A fonte tem cerca de ${px(size)} no lugar de ${px(font.fontSize)}`, px(font.fontSize), px(size)]);
  }
  if (isOther) found.push(['font-weight', `As letras são mais ${thickness > 1 ? 'grossas' : 'finas'} que as do protótipo, em ${weight(font.fontWeight)}`, weight(font.fontWeight), thickness > 1 ? 'mais grosso' : 'mais fino']);
  else if (!found.length && Math.abs(wide - 1) > 0.05) found.push(['font-family', `As letras têm outra largura, ${Math.round(Math.abs(wide - 1) * 100)}% ${wide > 1 ? 'maior' : 'menor'}. Confira se a fonte é ${font.fontFamily}`, font.fontFamily, null]);
  return found;
}

/** Where something of one side should be on the other, moved along with the nearest thing found on both. */
function placeOf(looks: Look[], others: Look[], at: number, pairs: Pairs): Rect {
  const { rect, parent } = looks[at]!;
  let best: { far: number; x: number; y: number } | null = null;
  for (const [a, b] of pairs) {
    if (a === 0) continue;
    const [from, to] = [looks[a]!.rect, others[b]!.rect];
    const far = distance(from, rect) + (looks[a]!.parent === parent ? 0 : 60);
    if (!best || far < best.far) best = { far, x: to.x - from.x, y: to.y - from.y };
  }
  return best ? moved(rect, best) : rect;
}
const turned = (pairs: Pairs): Pairs => new Map([...pairs].map(([a, b]) => [b, a]));

/** A drawing that no program tells about: how much of it is different, from 0 to 1. null when there is nothing there. */
function drawingChange({ reference, target }: { reference: Side; target: Side }, at: number, pairs: Pairs): number | null {
  const look = reference.looks[at]!;
  const place = placeOf(reference.looks, target.looks, at, pairs);
  if (!inkOf(target.bitmap, place)) return inkOf(reference.bitmap, look.rect) ? null : 0;
  let least = 1;
  for (const x of [-2, -1, 0, 1, 2]) for (const y of [-2, -1, 0, 1, 2]) least = Math.min(least, comparePictures(crop(reference.bitmap, look.rect), crop(target.bitmap, moved(place, { x, y }))).share);
  return least;
}

/** Plain boxes, lines and drawings are in the picture even when the program says nothing about them. */
function isDrawn(sides: { reference: Side; target: Side }, side: 'reference' | 'target', at: number, pairs: Pairs): boolean {
  const [here, there] = side === 'reference' ? [sides.reference, sides.target] : [sides.target, sides.reference];
  const look = here.looks[at]!;
  if (look.kind === 'image') return side === 'reference' && drawingChange(sides, at, pairs) !== null;
  if (look.kind !== 'box' || look.role !== 'generic') return false;
  const place = placeOf(here.looks, there.looks, at, side === 'reference' ? pairs : turned(pairs));
  // Part of a drawing, which is compared as a whole.
  if (side === 'target' && there.looks.some(({ kind, rect }) => kind === 'image' && holds(rect, place, 2))) return true;
  const sample = ({ bitmap }: Side, rect: Rect) => {
    const { x, y, width, height } = rect;
    return [{ ...rect, height: 1 }, { ...rect, y: y + height - 1, height: 1 }, { ...rect, width: 1 }, { ...rect, x: x + width - 1, width: 1 }, rect, { x: x - 2, y, width: 1, height }, { x, y: y - 2, width, height: 1 }].map((area) => mainColor(bitmap, area));
  };
  const expected = sample(here, look.rect);
  return [-2, -1, 0, 1, 2].some((x) => [-2, -1, 0, 1, 2].some((y) => sample(there, moved(place, { x, y })).every((color, index) => color === expected[index] || (color !== null && expected[index] !== null && sameColor(hexOf(color), hexOf(expected[index]!), FILL_TOLERANCE)))));
}
