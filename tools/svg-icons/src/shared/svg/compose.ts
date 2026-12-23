import { elementsOf, sizeOf, type SvgElement } from './read';
import { writeSvg } from './write';

/** The drawing as it goes in an `<img>` of a known size. `ink` is what `currentColor` becomes. */
export function sized(root: SvgElement, width: number, height: number, ink?: string): string {
  return writeSvg({ ...root, attributes: { ...root.attributes, width: String(width), height: String(height), ...(ink && { color: ink }) } });
}

/** An address for `<img>`, the only place where drawings are shown: nothing runs or is fetched in there. */
export const imageOf = (svg: string): string => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;

/** The size of a picture `width` pixels wide with the proportions of the drawing. */
export function fit(root: SvgElement, width: number): { width: number; height: number } {
  const box = sizeOf(root);
  return { width, height: Math.max(1, Math.round((width * box.height) / box.width)) };
}

/** The largest size with the proportions of the drawing that fits in a square. */
export function fitInside(root: SvgElement, side: number): { width: number; height: number } {
  const box = sizeOf(root);
  const scale = side / Math.max(box.width, box.height);
  return { width: Math.max(1, Math.round(box.width * scale)), height: Math.max(1, Math.round(box.height * scale)) };
}

export interface IconLook {
  /** `#rrggbb`, or null to let what is behind be seen. */
  background: string | null;
  /** The side of the drawing, from 0 to 1 of the side of the icon. */
  scale: number;
  /** Of the corners of the background: 0 is a square and 0.5 a circle. */
  corner: number;
  ink: string;
}

/** The drawing in the middle of a square, over a background. */
export function composeIcon(root: SvgElement, size: number, { background, scale, corner, ink }: IconLook): string {
  const side = 1000;
  const inner = Number((side * scale).toFixed(2));
  const start = Number(((side - inner) / 2).toFixed(2));
  const drawing: SvgElement = {
    ...root,
    attributes: { ...root.attributes, x: String(start), y: String(start), width: String(inner), height: String(inner), color: ink },
  };
  delete drawing.attributes.preserveAspectRatio;
  const radius = Number((side * corner).toFixed(2));
  const plate: SvgElement[] = background ? [{ name: 'rect', attributes: { width: String(side), height: String(side), ...(radius && { rx: String(radius) }), fill: background }, children: [] }] : [];
  return writeSvg({ name: 'svg', attributes: { viewBox: `0 0 ${side} ${side}`, width: String(size), height: String(size) }, children: [...plate, drawing] });
}

/** Without the sizes, for those who show it to decide. */
export function withoutSize(root: SvgElement): SvgElement {
  const { width: _, height: __, ...attributes } = root.attributes;
  return { ...root, attributes };
}

/** The name the AI gave, and the drawing without it: it would show up as a tip under the pointer. */
export function takeTitle(root: SvgElement): { title: string | null; root: SvgElement } {
  const isTitle = (child: SvgElement | string) => typeof child !== 'string' && child.name === 'title';
  const found = root.children.find(isTitle) as SvgElement | undefined;
  const title = found?.children.filter((child) => typeof child === 'string').join('').replace(/\s+/g, ' ').trim();
  return { title: title || null, root: { ...root, children: root.children.filter((child) => !isTitle(child)) } };
}

export const countElements = (root: SvgElement): number => [...elementsOf(root)].length;
