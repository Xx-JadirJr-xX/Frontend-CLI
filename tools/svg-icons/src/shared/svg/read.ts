import { ATTRIBUTES, ELEMENTS, FUNCTIONS, GEOMETRY, LINKED, PROPERTIES, STYLE_ONLY, WRAPPERS } from './allowed';
import { matches, parseDeclarations, parseStyleSheet, type Rule } from './css';
import { SvgError, parseXml, type RawElement } from './xml';

/** A part of a drawing in which everything is allowed. Only `readSvg` makes them from text. */
export interface SvgElement {
  name: string;
  attributes: Record<string, string>;
  /** Text only where it is drawn or names something. */
  children: (SvgElement | string)[];
}

export type Removed = 'script' | 'event' | 'external' | 'html' | 'animation' | 'rule';

export interface SafeSvg {
  root: SvgElement;
  /** What was dropped and may be missed, or was dangerous. The rest goes without a word. */
  removed: Partial<Record<Removed, number>>;
}

export const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';
const XLINK = /^(?:xlink|\w+):href$/;
/** Where spaces are drawn. */
export const TEXTUAL = new Set(['text', 'tspan', 'textPath', 'title', 'desc']);
const ANIMATION = /^(?:animate|animateMotion|animateTransform|animateColor|set|mpath|discard)$/;

/** Only pictures made of pixels. Another SVG in here would not have been checked. */
const PICTURE = /^data:image\/(?:png|jpe?g|gif|webp);base64,[a-z0-9+/=\s]+$/i;
const LOCAL = /^#[^\s"'()<>\\]+$/;
const LOCAL_URL = /url\(\s*(["']?)(#[^\s"'()<>\\]+)\1\s*\)/gi;

const LENGTH = /^[-+]?(?:\d*\.)?\d+(?:e[-+]?\d+)?(?:px|pt|pc|mm|cm|in|em|ex|rem|%)?$/i;

/** What repeating every `<use>` may add up to. A few lines of them can make millions. */
const MAX_DRAWN = 50_000;

/**
 * Reads a drawing from anywhere and keeps only what is on the list of what is allowed. What comes out
 * is written again from the tree, so nothing of the original text goes on. Throws `SvgError`.
 */
export function readSvg(text: string): SafeSvg {
  const raw = parseXml(text);
  if (raw.name !== 'svg' || !isSvg(raw)) throw new SvgError('A primeira marca precisa ser <svg>.', raw.at);
  const removed: SafeSvg['removed'] = {};
  const drop = (kind: Removed, count = 1) => (removed[kind] = (removed[kind] ?? 0) + count);

  const rules: Rule[] = [];
  for (const element of walk(raw)) {
    if (element.name !== 'style' || !isSvg(element)) continue;
    const sheet = parseStyleSheet(element.children.filter((child) => typeof child === 'string').join(''));
    rules.push(...sheet.rules);
    if (sheet.skipped) drop('rule', sheet.skipped);
  }

  const convert = (element: RawElement): (SvgElement | string)[] => {
    if (!isSvg(element)) {
      if (/xhtml/.test(element.namespace ?? '')) drop(element.name === 'script' ? 'script' : 'html');
      return [];
    }
    if (WRAPPERS.has(element.name)) return element.children.flatMap((child) => (typeof child === 'string' ? [child] : convert(child)));
    if (!ELEMENTS.has(element.name)) {
      if (/^script$/i.test(element.name)) drop('script');
      else if (element.name === 'foreignObject') drop('html');
      else if (element.name === 'feImage') drop('external');
      else if (ANIMATION.test(element.name)) drop('animation');
      return [];
    }
    const attributes = safeAttributes(element, rules, drop);
    if (element.name === 'image' && !attributes.href) return [];
    if (TEXTUAL.has(element.name)) return [{ name: element.name, attributes, children: element.children.flatMap((child) => (typeof child === 'string' ? [child] : convert(child))) }];
    return [{ name: element.name, attributes, children: element.children.flatMap((child) => (typeof child === 'string' ? [] : convert(child).filter((part) => typeof part !== 'string'))) }];
  };
  const root = convert(raw)[0] as SvgElement;
  root.attributes = { ...root.attributes, viewBox: viewBoxOf(root) };
  assertDrawable(root);
  return { root, removed };
}

/** Drawings without `xmlns` are common in pages, and no other kind of element is read here. */
const isSvg = ({ namespace }: RawElement) => namespace === null || namespace === SVG_NAMESPACE;

function* walk(element: RawElement): Generator<RawElement> {
  yield element;
  for (const child of element.children) if (typeof child !== 'string') yield* walk(child);
}

/** Every element of a drawing, the outer ones first. */
export function* elementsOf(element: SvgElement): Generator<SvgElement> {
  yield element;
  for (const child of element.children) if (typeof child !== 'string') yield* elementsOf(child);
}

function safeAttributes(element: RawElement, rules: Rule[], drop: (kind: Removed) => void): Record<string, string> {
  const given = new Map(element.attributes.map(({ name, value }) => [name, value]));
  const attributes: Record<string, string> = {};
  for (const [name, value] of given) {
    if (/^on/i.test(name)) drop('event');
    else if (name === 'href' || XLINK.test(name)) {
      const target = value.trim();
      const good = element.name === 'image' ? PICTURE.test(target) : LINKED.has(element.name) && LOCAL.test(target);
      // `href` wins over the older form, as in the browser.
      if (good && (name === 'href' || !given.has('href'))) attributes.href = element.name === 'image' ? target.replace(/\s/g, '') : target;
      else if (!good && target && (/^\s*javascript:/i.test(value) || !target.startsWith('#'))) drop(/^javascript:/i.test(target) ? 'script' : 'external');
    } else if (name === 'xml:space') {
      if (value === 'preserve') attributes[name] = value;
    } else if (name === 'id') {
      if (LOCAL.test(`#${value}`)) attributes.id = value;
    } else if (name === 'role' || name.startsWith('aria-')) {
      // Read aloud, never run.
      if (ATTRIBUTES.has(name)) attributes[name] = value;
    } else if (ATTRIBUTES.has(name) || PROPERTIES.has(name)) {
      const safe = safeValue(value);
      if (safe !== null) attributes[name] = safe;
      else drop(reasonOf(value));
    }
  }
  applyStyles(attributes, element.name, given, rules, drop);
  return attributes;
}

/** Turns what the style sheet and `style` say into attributes, which is what the controls and React understand. */
function applyStyles(attributes: Record<string, string>, name: string, given: Map<string, string>, rules: Rule[], drop: (kind: Removed) => void): void {
  const target = { name, id: given.get('id'), classes: new Set((given.get('class') ?? '').split(/\s+/)) };
  const own = parseDeclarations(given.get('style') ?? '').map((declaration) => ({ ...declaration, weight: 1_000_000 }));
  const declarations = [...rules.filter((rule) => matches(rule, target)).flatMap((rule) => rule.declarations.map((declaration) => ({ ...declaration, weight: rule.weight }))), ...own]
    .map((declaration) => ({ ...declaration, weight: declaration.weight + (declaration.important ? 10_000_000 : 0) }))
    // Stable: between equals, the last one written wins.
    .sort((a, b) => a.weight - b.weight);
  const style: Record<string, string> = {};
  for (const { name: property, value } of declarations) {
    const names = property === 'marker' ? ['marker-start', 'marker-mid', 'marker-end'] : [property];
    if (property === 'transform') {
      const plain = value.replace(/(\d)(?:px|deg)\b/g, '$1');
      if (/^(?:(?:matrix|translate|scale|rotate|skewX|skewY)\([-+\d.e,\s]*\)\s*)+$|^none$/.test(plain)) attributes.transform = plain === 'none' ? '' : plain;
      else drop('rule');
      if (!attributes.transform) delete attributes.transform;
      continue;
    }
    if (GEOMETRY.has(property)) {
      // An attribute takes a length. It cannot be calculated or left to the browser.
      if (LENGTH.test(value)) attributes[property] = value.replace(/px$/, '');
      else drop('rule');
      continue;
    }
    // Would change what is seen, and has no attribute that says the same.
    if (property === 'font' || property === 'd') drop('rule');
    if (/^animation(?:-name)?$/.test(property) && value !== 'none') drop('animation');
    if (!names.every((item) => PROPERTIES.has(item) || STYLE_ONLY.has(item))) continue;
    const safe = safeValue(value);
    if (safe === null) drop(reasonOf(value));
    else for (const item of names) (STYLE_ONLY.has(item) ? style : attributes)[item] = safe.replace(/^(-?[\d.]+)px$/, '$1');
  }
  const kept = Object.entries(style);
  if (kept.length) attributes.style = kept.map(([property, value]) => `${property}:${value}`).join(';');
}

const reasonOf = (value: string): Removed => (/url|image|src|\\/i.test(value) ? 'external' : 'rule');

/** null when the value could reach something outside the drawing. */
function safeValue(value: string): string | null {
  // A backslash writes any letter in CSS without showing it.
  if (/[\\;{}]/.test(value)) return null;
  const rest = value.replace(LOCAL_URL, ' ');
  for (const [, name] of rest.matchAll(/([\w-]*)\s*\(/g)) if (name && !FUNCTIONS.has(name.toLowerCase())) return null;
  return value.replace(LOCAL_URL, 'url($2)').trim();
}

/** In pixels, or null for what depends on where the drawing is shown. */
function length(value: string | undefined): number | null {
  const found = /^\s*(\d*\.?\d+(?:e[-+]?\d+)?)\s*(px|pt|pc|mm|cm|in|)\s*$/i.exec(value ?? '');
  if (!found) return null;
  const factor = { px: 1, '': 1, pt: 4 / 3, pc: 16, mm: 96 / 25.4, cm: 96 / 2.54, in: 96 }[found[2]!.toLowerCase()]!;
  const pixels = Number(found[1]) * factor;
  return pixels > 0 && Number.isFinite(pixels) ? pixels : null;
}

function viewBoxOf({ attributes }: SvgElement): string {
  if (attributes.viewBox !== undefined) {
    const numbers = attributes.viewBox.trim().split(/[\s,]+/).map(Number);
    if (numbers.length === 4 && numbers.every(Number.isFinite) && numbers[2]! > 0 && numbers[3]! > 0) return numbers.join(' ');
    throw new SvgError('O viewBox precisa de quatro números, com largura e altura maiores que zero.');
  }
  const [width, height] = [length(attributes.width), length(attributes.height)];
  if (width === null || height === null) throw new SvgError('Falta o viewBox, que diz o tamanho do desenho.');
  return `0 0 ${Number(width.toFixed(3))} ${Number(height.toFixed(3))}`;
}

/** The four numbers of the `viewBox`, which every drawing here has. */
export function sizeOf(root: SvgElement): { x: number; y: number; width: number; height: number } {
  const [x = 0, y = 0, width = 1, height = 1] = root.attributes.viewBox!.split(' ').map(Number);
  return { x, y, width, height };
}

/** The ids an element points to. */
export const referencesOf = ({ attributes }: SvgElement): string[] =>
  Object.entries(attributes).flatMap(([name, value]) => (name === 'href' ? (value.startsWith('#') ? [value.slice(1)] : []) : name === 'id' ? [] : [...value.matchAll(LOCAL_URL)].map(([, , id]) => id!.slice(1))));

/** Refuses what would take the browser forever to draw. */
function assertDrawable(root: SvgElement): void {
  const byId = new Map<string, SvgElement>();
  for (const element of elementsOf(root)) if (element.attributes.id && !byId.has(element.attributes.id)) byId.set(element.attributes.id, element);
  const totals = new Map<SvgElement, number>();
  const counting = new Set<SvgElement>();
  const count = (element: SvgElement): number => {
    const known = totals.get(element);
    if (known !== undefined) return known;
    if (counting.has(element)) throw new SvgError('Uma parte do desenho repete a si mesma, sem fim.');
    counting.add(element);
    // Each points to the next, thousands of times. Nobody draws like that.
    if (counting.size > 1000) throw new SvgError('O desenho repete partes demais.');
    let total = 1;
    for (const id of referencesOf(element)) {
      const target = byId.get(id);
      if (target) total += count(target);
    }
    for (const child of element.children) if (typeof child !== 'string') total += count(child);
    counting.delete(element);
    if (total > MAX_DRAWN) throw new SvgError('O desenho repete partes demais.');
    totals.set(element, total);
    return total;
  };
  count(root);
}

const LABELS: Record<Removed, [one: string, many: string]> = {
  script: ['1 script', 'scripts'],
  event: ['1 ação ligada a eventos', 'ações ligadas a eventos'],
  external: ['1 endereço de fora', 'endereços de fora'],
  html: ['1 trecho de HTML', 'trechos de HTML'],
  animation: ['1 animação', 'animações'],
  rule: ['1 regra de estilo que não é aceita aqui', 'regras de estilo que não são aceitas aqui'],
};

/** "2 scripts e 1 endereço de fora", or null when nothing was missed. */
export function describeRemoved(removed: SafeSvg['removed']): string | null {
  const parts = Object.entries(removed).map(([kind, count]) => (count === 1 ? LABELS[kind as Removed][0] : `${count} ${LABELS[kind as Removed][1]}`));
  return parts.length ? new Intl.ListFormat('pt-BR').format(parts) : null;
}
