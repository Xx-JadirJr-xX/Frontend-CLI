// What is done to a picture, as data. The original is never touched: see "As edições são dados" in PLANO.md.

export interface Size {
  width: number;
  height: number;
}

export interface Point {
  x: number;
  y: number;
}

export interface Rect extends Point, Size {}

/** Changes the shape of the picture. They happen in order, each over what the previous one left. */
export type Shape =
  | { type: 'crop'; rect: Rect }
  /** To the right, in quarters of a turn. */
  | { type: 'turn'; quarters: 1 | 2 | 3 }
  | { type: 'flip'; axis: 'horizontal' | 'vertical' }
  /** In degrees, to the right. What would be left empty in the corners is cut. */
  | { type: 'straighten'; angle: number }
  | { type: 'resize'; width: number; height: number }
  /** More or less room around the picture, which goes to `x` and `y`. Without a colour the room is transparent. */
  | { type: 'canvas'; width: number; height: number; x: number; y: number; color: string | null };

/** All go from -100 to 100, or from 0 when there is no opposite. 0 changes nothing. */
export interface Adjust {
  brightness: number;
  contrast: number;
  saturation: number;
  temperature: number;
  sharpness: number;
  blur: number;
}

export type Mark = { id: string; color: string } & (
  | { type: 'arrow'; from: Point; to: Point; width: number }
  | { type: 'box'; rect: Rect; width: number }
  /** `at` is the middle, so it stays over what it is about when the picture turns. */
  | { type: 'text'; at: Point; text: string; size: number }
  | { type: 'number'; at: Point; value: number; size: number }
  /** Destroys what is under it. */
  | { type: 'hide'; rect: Rect; mode: 'blur' | 'cover' }
);

export interface Edits {
  shapes: Shape[];
  adjust: Adjust;
  /** Over the picture as it is after the shapes. The last one is on top. */
  marks: Mark[];
}

export const NO_ADJUST: Adjust = { brightness: 0, contrast: 0, saturation: 0, temperature: 0, sharpness: 0, blur: 0 };
export const NO_EDITS: Edits = { shapes: [], adjust: NO_ADJUST, marks: [] };

export const MAX_SIDE = 20_000;
/** What the editor can keep in memory. */
export const MAX_PIXELS = 100_000_000;

export const isAdjusted = (adjust: Adjust): boolean => Object.values(adjust).some((value) => value !== 0);
export const isEdited = ({ shapes, adjust, marks }: Edits): boolean => shapes.length > 0 || marks.length > 0 || isAdjusted(adjust);

const RADIANS = Math.PI / 180;

/** The largest picture with the same proportions that fits inside one that was turned by `angle`. */
export function insideTurned({ width, height }: Size, angle: number): Size {
  const cos = Math.abs(Math.cos(angle * RADIANS));
  const sin = Math.abs(Math.sin(angle * RADIANS));
  const scale = Math.min(width / (width * cos + height * sin), height / (width * sin + height * cos));
  return { width: Math.max(1, Math.floor(width * scale)), height: Math.max(1, Math.floor(height * scale)) };
}

/** Whole points, inside the picture and never empty. */
export function clampRect(rect: Rect, { width, height }: Size): Rect {
  const x = Math.min(width - 1, Math.max(0, Math.round(rect.x)));
  const y = Math.min(height - 1, Math.max(0, Math.round(rect.y)));
  return { x, y, width: Math.min(width - x, Math.max(1, Math.round(rect.width))), height: Math.min(height - y, Math.max(1, Math.round(rect.height))) };
}

export function sizeAfter({ width, height }: Size, shape: Shape): Size {
  const size = { width, height };
  switch (shape.type) {
    case 'crop': {
      const rect = clampRect(shape.rect, size);
      return { width: rect.width, height: rect.height };
    }
    case 'turn':
      return shape.quarters === 2 ? size : { width: height, height: width };
    case 'flip':
      return size;
    case 'straighten':
      return insideTurned(size, shape.angle);
    case 'resize':
    case 'canvas':
      return { width: shape.width, height: shape.height };
  }
}

export const sizeOf = (original: Size, shapes: Shape[]): Size => shapes.reduce(sizeAfter, original);

/** Where a point of the picture goes when its shape changes. */
export function movePoint({ x, y }: Point, shape: Shape, before: Size): Point {
  const { width, height } = before;
  switch (shape.type) {
    case 'crop': {
      const rect = clampRect(shape.rect, before);
      return { x: x - rect.x, y: y - rect.y };
    }
    case 'turn':
      if (shape.quarters === 1) return { x: height - y, y: x };
      return shape.quarters === 2 ? { x: width - x, y: height - y } : { x: y, y: width - x };
    case 'flip':
      return shape.axis === 'horizontal' ? { x: width - x, y } : { x, y: height - y };
    case 'straighten': {
      const after = insideTurned(before, shape.angle);
      const cos = Math.cos(shape.angle * RADIANS);
      const sin = Math.sin(shape.angle * RADIANS);
      const [dx, dy] = [x - width / 2, y - height / 2];
      return { x: dx * cos - dy * sin + after.width / 2, y: dx * sin + dy * cos + after.height / 2 };
    }
    case 'resize':
      return { x: (x * shape.width) / width, y: (y * shape.height) / height };
    case 'canvas':
      return { x: x + shape.x, y: y + shape.y };
  }
}

/** The area that holds a rectangle after its corners move. Larger than it when the angle is not a right one. */
export function moveRect(rect: Rect, move: (point: Point) => Point): Rect {
  const corners = [
    { x: rect.x, y: rect.y },
    { x: rect.x + rect.width, y: rect.y },
    { x: rect.x, y: rect.y + rect.height },
    { x: rect.x + rect.width, y: rect.y + rect.height },
  ].map(move);
  const xs = corners.map(({ x }) => x);
  const ys = corners.map(({ y }) => y);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
}

/** Points around an area that took something from inside it when the picture was drawn again in another size or angle. */
function reach(shape: Shape, before: Size): number {
  if (shape.type === 'straighten') return 2;
  if (shape.type === 'resize') return Math.ceil(3 * Math.max(1, shape.width / before.width, shape.height / before.height));
  return 0;
}

/** `more` makes a hidden area larger, so nothing shows at its border. */
function moveMark(mark: Mark, move: (point: Point) => Point, scale = 1, more = 0): Mark {
  switch (mark.type) {
    case 'arrow':
      return { ...mark, from: move(mark.from), to: move(mark.to), width: mark.width * scale };
    case 'box':
      return { ...mark, rect: moveRect(mark.rect, move), width: mark.width * scale };
    case 'text':
    case 'number':
      return { ...mark, at: move(mark.at), size: mark.size * scale };
    case 'hide': {
      const { x, y, width, height } = moveRect(mark.rect, move);
      return { ...mark, rect: { x: x - more, y: y - more, width: width + more * 2, height: height + more * 2 } };
    }
  }
}

/** Nothing of it is left inside the picture. */
function isOutside(mark: Mark, { width, height }: Size): boolean {
  if (mark.type !== 'box' && mark.type !== 'hide') return false;
  const { rect } = mark;
  return rect.x >= width || rect.y >= height || rect.x + rect.width <= 0 || rect.y + rect.height <= 0;
}

/** Changes the shape of the picture and takes the marks along. */
export function withShape(edits: Edits, shape: Shape, original: Size): Edits {
  const before = sizeOf(original, edits.shapes);
  const after = sizeAfter(before, shape);
  const scale = shape.type === 'resize' ? Math.sqrt((shape.width * shape.height) / (before.width * before.height)) : 1;
  const marks = edits.marks.map((mark) => moveMark(mark, (point) => movePoint(point, shape, before), scale, reach(shape, before))).filter((mark) => !isOutside(mark, after));
  return { ...edits, shapes: [...edits.shapes, shape], marks };
}

/** The angle of the picture as it is now, when straightening it was the last thing done. */
export function angleOf({ shapes }: Edits): number {
  const last = shapes.at(-1);
  return last?.type === 'straighten' ? last.angle : 0;
}

/** Straightens by `angle` in place of what the last one had done, so the picture is only drawn again once. */
export function withAngle(edits: Edits, angle: number, original: Size): Edits {
  const last = edits.shapes.at(-1);
  if (last?.type !== 'straighten') return angle ? withShape(edits, { type: 'straighten', angle }, original) : edits;
  const shapes = edits.shapes.slice(0, -1);
  const before = sizeOf(original, shapes);
  const after = sizeAfter(before, last);
  const back = ({ x, y }: Point) => {
    // The same turn, the other way and around the other middle.
    const cos = Math.cos(last.angle * RADIANS);
    const sin = Math.sin(last.angle * RADIANS);
    const [dx, dy] = [x - after.width / 2, y - after.height / 2];
    return { x: dx * cos + dy * sin + before.width / 2, y: -dx * sin + dy * cos + before.height / 2 };
  };
  const upright = { ...edits, shapes, marks: edits.marks.map((mark) => moveMark(mark, back)) };
  return angle ? withShape(upright, { type: 'straighten', angle }, original) : upright;
}

/** Moves a mark without changing it. */
export const shifted = (mark: Mark, dx: number, dy: number): Mark => moveMark(mark, ({ x, y }) => ({ x: x + dx, y: y + dy }));

export const nextNumber = (marks: Mark[]): number => Math.max(0, ...marks.map((mark) => (mark.type === 'number' ? mark.value : 0))) + 1;
