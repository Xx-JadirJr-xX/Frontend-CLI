import { elementsOf, type SvgElement } from './read';

/** The colours that have a name in CSS. */
const NAMED = Object.fromEntries(
  `aliceblue f0f8ff antiquewhite faebd7 aqua 00ffff aquamarine 7fffd4 azure f0ffff beige f5f5dc bisque ffe4c4 black 000000
  blanchedalmond ffebcd blue 0000ff blueviolet 8a2be2 brown a52a2a burlywood deb887 cadetblue 5f9ea0 chartreuse 7fff00
  chocolate d2691e coral ff7f50 cornflowerblue 6495ed cornsilk fff8dc crimson dc143c cyan 00ffff darkblue 00008b
  darkcyan 008b8b darkgoldenrod b8860b darkgray a9a9a9 darkgreen 006400 darkgrey a9a9a9 darkkhaki bdb76b
  darkmagenta 8b008b darkolivegreen 556b2f darkorange ff8c00 darkorchid 9932cc darkred 8b0000 darksalmon e9967a
  darkseagreen 8fbc8f darkslateblue 483d8b darkslategray 2f4f4f darkslategrey 2f4f4f darkturquoise 00ced1
  darkviolet 9400d3 deeppink ff1493 deepskyblue 00bfff dimgray 696969 dimgrey 696969 dodgerblue 1e90ff
  firebrick b22222 floralwhite fffaf0 forestgreen 228b22 fuchsia ff00ff gainsboro dcdcdc ghostwhite f8f8ff gold ffd700
  goldenrod daa520 gray 808080 green 008000 greenyellow adff2f grey 808080 honeydew f0fff0 hotpink ff69b4
  indianred cd5c5c indigo 4b0082 ivory fffff0 khaki f0e68c lavender e6e6fa lavenderblush fff0f5 lawngreen 7cfc00
  lemonchiffon fffacd lightblue add8e6 lightcoral f08080 lightcyan e0ffff lightgoldenrodyellow fafad2
  lightgray d3d3d3 lightgreen 90ee90 lightgrey d3d3d3 lightpink ffb6c1 lightsalmon ffa07a lightseagreen 20b2aa
  lightskyblue 87cefa lightslategray 778899 lightslategrey 778899 lightsteelblue b0c4de lightyellow ffffe0
  lime 00ff00 limegreen 32cd32 linen faf0e6 magenta ff00ff maroon 800000 mediumaquamarine 66cdaa mediumblue 0000cd
  mediumorchid ba55d3 mediumpurple 9370db mediumseagreen 3cb371 mediumslateblue 7b68ee mediumspringgreen 00fa9a
  mediumturquoise 48d1cc mediumvioletred c71585 midnightblue 191970 mintcream f5fffa mistyrose ffe4e1
  moccasin ffe4b5 navajowhite ffdead navy 000080 oldlace fdf5e6 olive 808000 olivedrab 6b8e23 orange ffa500
  orangered ff4500 orchid da70d6 palegoldenrod eee8aa palegreen 98fb98 paleturquoise afeeee palevioletred db7093
  papayawhip ffefd5 peachpuff ffdab9 peru cd853f pink ffc0cb plum dda0dd powderblue b0e0e6 purple 800080
  rebeccapurple 663399 red ff0000 rosybrown bc8f8f royalblue 4169e1 saddlebrown 8b4513 salmon fa8072
  sandybrown f4a460 seagreen 2e8b57 seashell fff5ee sienna a0522d silver c0c0c0 skyblue 87ceeb slateblue 6a5acd
  slategray 708090 slategrey 708090 snow fffafa springgreen 00ff7f steelblue 4682b4 tan d2b48c teal 008080
  thistle d8bfd8 tomato ff6347 turquoise 40e0d0 violet ee82ee wheat f5deb3 white ffffff whitesmoke f5f5f5
  yellow ffff00 yellowgreen 9acd32`
    .trim()
    .split(/\s+/)
    .reduce<[string, string][]>((pairs, word, index) => (index % 2 ? (pairs.at(-1)![1] = word) : pairs.push([word, '']), pairs), []),
);

const byte = (value: number) => Math.round(Math.max(0, Math.min(255, value))).toString(16).padStart(2, '0');

/** `#rrggbb`, or `#rrggbbaa` when it lets something through. null for what has no fixed colour, such as `var()`. */
export function toHex(value: string): string | null {
  const text = value.trim().toLowerCase();
  if (Object.hasOwn(NAMED, text)) return `#${NAMED[text]}`;
  const hex = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/.exec(text)?.[1];
  if (hex) return dropOpaque(`#${hex.length < 6 ? [...hex].map((digit) => digit + digit).join('') : hex}`);
  const call = /^(rgb|hsl)a?\(([^()]*)\)$/.exec(text);
  if (!call) return null;
  const parts = call[2]!.split(/[\s,/]+/).filter(Boolean);
  if (parts.length < 3 || parts.length > 4 || parts.some((part) => !/^[-+]?(?:\d*\.)?\d+(?:%|deg)?$/.test(part))) return null;
  const number = (part: string, whole: number) => (part.endsWith('%') ? (parseFloat(part) / 100) * whole : parseFloat(part));
  const alpha = parts[3] === undefined ? 1 : number(parts[3], 1);
  const channels = call[1] === 'rgb' ? parts.slice(0, 3).map((part) => number(part, 255)) : fromHsl(parseFloat(parts[0]!), parseFloat(parts[1]!) / 100, parseFloat(parts[2]!) / 100);
  return dropOpaque(`#${channels.map(byte).join('')}${byte(alpha * 255)}`);
}

const dropOpaque = (hex: string) => (hex.length === 9 && hex.endsWith('ff') ? hex.slice(0, 7) : hex);

function fromHsl(hue: number, saturation: number, light: number): number[] {
  const spread = saturation * Math.min(light, 1 - light);
  return [0, 8, 4].map((offset) => {
    const place = (((offset + hue / 30) % 12) + 12) % 12;
    return 255 * (light - spread * Math.max(-1, Math.min(place - 3, 9 - place, 1)));
  });
}

const PAINTS = ['fill', 'stroke', 'stop-color', 'flood-color', 'lighting-color'] as const;
const SHAPES = new Set(['path', 'rect', 'circle', 'ellipse', 'polyline', 'polygon', 'text', 'use']);
const NO_COLOR = /^(?:none|transparent|inherit|initial|unset|context-\w+)$|^url\(/i;

/** Black that is nowhere in the text: what has no `fill` is painted with it. */
export const UNSAID = 'unsaid';
/** The colour of the text around the drawing, in the page that shows it. */
export const INK = 'currentcolor';

export interface PaletteColor {
  /** What tells it apart: a `#hex`, `INK`, `UNSAID`, or the text of one that has no fixed colour. */
  key: string;
  /** For the colour field, without transparency. null when it is not known. */
  hex: string | null;
  uses: number;
}

const keyOf = (value: string) => (value.toLowerCase() === INK ? INK : (toHex(value) ?? value));

/** In masks and cuts, colours are light and dark and not something to be seen. */
function* painted(element: SvgElement): Generator<SvgElement> {
  if (element.name === 'mask' || element.name === 'clipPath') return;
  yield element;
  for (const child of element.children) if (typeof child !== 'string') yield* painted(child);
}

/** Whether something is painted with the black that nobody wrote. */
function hasUnsaid(element: SvgElement, said = false): boolean {
  if (['mask', 'clipPath', 'title', 'desc'].includes(element.name)) return false;
  const known = said || element.attributes.fill !== undefined;
  if (SHAPES.has(element.name) && element.name !== 'use' && !known) return true;
  return element.children.some((child) => typeof child !== 'string' && hasUnsaid(child, known));
}

/** The colours in use, the most used first. */
export function paletteOf(root: SvgElement): PaletteColor[] {
  const uses = new Map<string, number>();
  for (const { attributes } of painted(root)) {
    for (const name of PAINTS) {
      const value = attributes[name];
      if (value === undefined || NO_COLOR.test(value)) continue;
      uses.set(keyOf(value), (uses.get(keyOf(value)) ?? 0) + 1);
    }
  }
  if (hasUnsaid(root)) uses.set(UNSAID, 1);
  return [...uses]
    .map(([key, count]) => ({ key, hex: key === UNSAID || key === INK ? '#000000' : key.startsWith('#') ? key.slice(0, 7) : null, uses: count }))
    .sort((a, b) => b.uses - a.uses);
}

/** Changes a colour everywhere it is used. `next` is `#rrggbb` or `currentColor`. What was half transparent stays so. */
export function replaceColor(root: SvgElement, key: string, next: string): SvgElement {
  const copy = structuredClone(root);
  if (key === UNSAID) {
    // The masks would take the new colour too, and hide something else.
    for (const element of elementsOf(copy)) if (element.name === 'mask') element.attributes.fill ??= '#000';
    copy.attributes.fill = next;
    return copy;
  }
  const alpha = key.length === 9 && next.startsWith('#') ? key.slice(7) : '';
  for (const { attributes } of painted(copy)) {
    for (const name of PAINTS) {
      const value = attributes[name];
      if (value !== undefined && !NO_COLOR.test(value) && keyOf(value) === key) attributes[name] = next + alpha;
    }
  }
  return copy;
}

export const usesInk = (root: SvgElement): boolean => [...elementsOf(root)].some(({ attributes }) => PAINTS.some((name) => attributes[name]?.toLowerCase() === INK));
