import type { Rect } from './model';

export interface Font {
  color: string;
  fontSize: number;
  fontWeight: number;
  fontFamily: string;
  /** How wide the font writes, because the same one can go by several names. */
  fontFingerprint: number;
  italic: boolean;
  decoration: string;
  letterSpacing: number;
  /** null is the one of the font. */
  lineHeight: number | null;
}

/** What a program of Windows says about its own letters. Most say nothing. */
export interface ToldFont {
  family: string;
  size: number;
  /** 0 when it is not told. */
  weight: number;
  italic: boolean;
}

export interface Box {
  background: string;
  /** A gradient or an image. */
  picture: string;
  /** Top, right, bottom and left. `0` when there is none. */
  borders: string[];
  radius: number[];
  shadow: string;
  outline: string;
}

/**
 * Something that can be seen on a page. The markup of a prototype and of the real application is
 * almost never the same, so pages are compared by what they show and not by their elements.
 */
export interface Look {
  kind: 'page' | 'box' | 'text' | 'image' | 'field';
  /** Of the control or heading it belongs to. */
  role: string;
  name: string;
  text: string;
  rect: Rect;
  /** Position in the list of what is around it. -1 for the page. */
  parent: number;
  lines: number;
  link: string;
  state: string;
  opacity: number;
  font: Font | null;
  /** Only in a window, whose letters are otherwise measured in the picture. */
  told?: ToldFont;
  box: Box | null;
}

