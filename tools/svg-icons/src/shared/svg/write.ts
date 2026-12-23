import { SVG_NAMESPACE, TEXTUAL, type SvgElement } from './read';
import { FORBIDDEN } from './xml';

const clean = (text: string) => text.replace(FORBIDDEN, '').toWellFormed();
const escapeText = (text: string) => clean(text).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
const escapeValue = (text: string) => escapeText(text).replaceAll('"', '&quot;').replace(/[\t\n\r]/g, (char) => (char === '\n' ? '&#10;' : char === '\r' ? '&#13;' : '&#9;'));

/** Long lists of numbers, where a line break is the same as a space. */
const NUMBERS = new Set(['d', 'points', 'values', 'tableValues', 'viewBox']);

const attributesOf = (attributes: Record<string, string>) =>
  Object.entries(attributes)
    .map(([name, value]) => ` ${name}="${escapeValue(NUMBERS.has(name) ? value.replace(/\s+/g, ' ') : value)}"`)
    .join('');

/** The text of a drawing, ready to be read by people. In text that is drawn every space counts, so it stays in one line. */
export function writeSvg(root: SvgElement): string {
  const write = (element: SvgElement, indent: string, inline: boolean): string => {
    const start = `${indent}<${element.name}${attributesOf(element.attributes)}`;
    if (!element.children.length) return `${start}/>`;
    const flat = inline || TEXTUAL.has(element.name);
    const children = element.children.map((child) => (typeof child === 'string' ? escapeText(child) : write(child, flat ? '' : `${indent}  `, flat)));
    return flat ? `${start}>${children.join('')}</${element.name}>` : `${start}>\n${children.join('\n')}\n${indent}</${element.name}>`;
  };
  const { viewBox, ...rest } = root.attributes;
  return `${write({ ...root, attributes: { xmlns: SVG_NAMESPACE, viewBox: viewBox!, ...rest } }, '', false)}\n`;
}
