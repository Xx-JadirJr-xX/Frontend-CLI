import { isAdjusted, type Edits, type Mark } from '../edits';
import { applyAdjust } from './adjust';
import { coverAgain, hide } from './hide';
import type { Pixels } from './index';
import { resize } from './resize';
import { applyShape } from './shape';

/** Draws arrows, boxes, texts and numbers over a picture. Needs the canvas of the page. */
export type DrawMarks = (picture: Pixels, marks: Mark[], scale: number) => void;

/** One step of the way, kept while what it depends on is the same. */
interface Step {
  key: string;
  picture: Pixels;
}

/**
 * The only way from the original to what is seen and to what is saved. `scale` is the size of
 * `source` compared with the original: 1, or less for a copy that follows the mouse.
 */
export class Renderer {
  private shaped: Step | null = null;
  private adjusted: Step | null = null;

  constructor(
    private readonly source: Pixels,
    private readonly scale: number,
    private readonly drawMarks: DrawMarks,
  ) {}

  render({ shapes, adjust, marks }: Edits): Pixels {
    const shaped = this.shape(shapes);
    const hidden = marks.filter((mark) => mark.type === 'hide');
    const key = JSON.stringify([shapes, adjust, hidden]);
    if (this.adjusted?.key !== key) {
      let picture = shaped;
      if (hidden.length || isAdjusted(adjust)) {
        picture = { ...shaped, data: shaped.data.slice() };
        hide(picture, hidden, this.scale);
        applyAdjust(picture, adjust, this.scale);
        coverAgain(picture, hidden, this.scale);
      }
      this.adjusted = { key, picture };
    }
    // The steps above are used again, so what is given away is always a copy.
    const { width, height, data } = this.adjusted.picture;
    const result = { width, height, data: data.slice() };
    this.drawMarks(result, marks, this.scale);
    return result;
  }

  private shape(shapes: Edits['shapes']): Pixels {
    const key = JSON.stringify(shapes);
    if (this.shaped?.key !== key) this.shaped = { key, picture: shapes.reduce((picture, shape) => applyShape(picture, shape, this.scale), this.source) };
    return this.shaped.picture;
  }
}

/** Enough to follow the mouse, and to fill most of a screen. */
const LIVE_PIXELS = 1_500_000;

/** A smaller copy, to draw faster while something is being moved. null when the picture is already small. */
export function smallerCopy(source: Pixels): { picture: Pixels; scale: number } | null {
  const scale = Math.sqrt(LIVE_PIXELS / (source.width * source.height));
  if (scale > 0.8) return null;
  const width = Math.max(1, Math.round(source.width * scale));
  return { picture: resize(source, width, Math.max(1, Math.round(source.height * scale))), scale: width / source.width };
}
