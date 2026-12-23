// Draws arrows, boxes, texts and numbers. Runs in the worker for the picture, and in the page to know how large they are.
import type { Mark, Rect } from '@tool/shared/edits';
import { parseColor, type Pixels } from '@tool/shared/pixels';

type Context = OffscreenCanvasRenderingContext2D;
export type Drawn = Exclude<Mark, { type: 'hide' }>;

export const FONT = "'Segoe UI', sans-serif";
export const FONT_WEIGHT = 600;
export const LINE_HEIGHT = 1.25;

const contextOf = (width: number, height: number): Context => new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently: true })!;
let measuring: Context | null = null;

/** Dark over light colours, and light over dark ones. */
export function contrastOf(color: string): string {
  const [r, g, b] = parseColor(color);
  return r * 0.299 + g * 0.587 + b * 0.114 > 150 ? '#000000' : '#ffffff';
}

const headOf = (width: number) => Math.max(8, width * 4.5);

export function textSize(text: string, size: number): { width: number; height: number } {
  measuring ??= contextOf(1, 1);
  // Measured large and reduced: letters are not exactly proportional at small sizes.
  measuring.font = `${FONT_WEIGHT} 100px ${FONT}`;
  const lines = text.split('\n');
  return { width: (Math.max(...lines.map((line) => measuring!.measureText(line).width)) * size) / 100, height: lines.length * size * LINE_HEIGHT };
}

/** The area a mark takes, as the user sees it. */
export function areaOf(mark: Mark): Rect {
  switch (mark.type) {
    case 'box':
    case 'hide':
      return mark.rect;
    case 'arrow': {
      const x = Math.min(mark.from.x, mark.to.x);
      const y = Math.min(mark.from.y, mark.to.y);
      return { x, y, width: Math.max(mark.from.x, mark.to.x) - x, height: Math.max(mark.from.y, mark.to.y) - y };
    }
    case 'text': {
      const { width, height } = textSize(mark.text || ' ', mark.size);
      return { x: mark.at.x - width / 2, y: mark.at.y - height / 2, width, height };
    }
    case 'number': {
      const side = mark.size * 1.8;
      return { x: mark.at.x - side / 2, y: mark.at.y - side / 2, width: side, height: side };
    }
  }
}

/** What is drawn outside of the area: half of a line, the head of an arrow, the border of the letters. */
function margin(mark: Drawn): number {
  if (mark.type === 'arrow') return headOf(mark.width);
  return mark.type === 'box' ? mark.width / 2 : mark.size * 0.3;
}

function drawArrow(context: Context, { from, to, width }: Extract<Mark, { type: 'arrow' }>): void {
  const length = Math.hypot(to.x - from.x, to.y - from.y);
  if (!length) return;
  const head = Math.min(headOf(width), length);
  const [ux, uy] = [(to.x - from.x) / length, (to.y - from.y) / length];
  // The line ends inside the head, or its square end would show at the tip.
  const neck = { x: to.x - ux * head * 0.8, y: to.y - uy * head * 0.8 };
  context.lineWidth = width;
  context.lineCap = 'round';
  context.beginPath();
  context.moveTo(from.x, from.y);
  context.lineTo(neck.x, neck.y);
  context.stroke();
  context.beginPath();
  context.moveTo(to.x, to.y);
  for (const side of [1, -1]) context.lineTo(to.x - ux * head - uy * head * 0.45 * side, to.y - uy * head + ux * head * 0.45 * side);
  context.closePath();
  context.fill();
}

function drawText(context: Context, { at, text, size, color }: Extract<Mark, { type: 'text' }>): void {
  const area = textSize(text, size);
  context.font = `${FONT_WEIGHT} ${size}px ${FONT}`;
  context.textAlign = 'left';
  context.textBaseline = 'middle';
  context.lineJoin = 'round';
  // A border of the opposite colour, so it can be read over anything.
  context.strokeStyle = contrastOf(color);
  context.lineWidth = size * 0.14;
  text.split('\n').forEach((line, index) => {
    const y = at.y - area.height / 2 + (index + 0.5) * size * LINE_HEIGHT;
    context.strokeText(line, at.x - area.width / 2, y);
    context.fillText(line, at.x - area.width / 2, y);
  });
}

function drawNumber(context: Context, { at, value, size, color }: Extract<Mark, { type: 'number' }>): void {
  context.beginPath();
  context.arc(at.x, at.y, size * 0.9, 0, Math.PI * 2);
  context.fill();
  context.strokeStyle = contrastOf(color);
  context.lineWidth = size * 0.08;
  context.stroke();
  context.fillStyle = contrastOf(color);
  context.font = `700 ${size * (value > 99 ? 0.75 : 1)}px ${FONT}`;
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillText(String(value), at.x, at.y + size * 0.05);
}

function draw(context: Context, mark: Drawn): void {
  context.strokeStyle = mark.color;
  context.fillStyle = mark.color;
  if (mark.type === 'arrow') drawArrow(context, mark);
  else if (mark.type === 'text') drawText(context, mark);
  else if (mark.type === 'number') drawNumber(context, mark);
  else {
    context.lineWidth = mark.width;
    context.lineJoin = 'round';
    context.strokeRect(mark.rect.x, mark.rect.y, mark.rect.width, mark.rect.height);
  }
}

/** Puts a drawing over the picture. Where it is transparent, the points of the picture stay exactly as they were. */
function lay({ data, width }: Pixels, layer: ImageData, left: number, top: number): void {
  for (let y = 0, from = 0; y < layer.height; y++) {
    let to = ((top + y) * width + left) * 4;
    for (let x = 0; x < layer.width; x++, from += 4, to += 4) {
      const over = layer.data[from + 3]! / 255;
      if (!over) continue;
      const under = (data[to + 3]! / 255) * (1 - over);
      const total = over + under;
      for (let i = 0; i < 3; i++) data[to + i] = (layer.data[from + i]! * over + data[to + i]! * under) / total;
      data[to + 3] = total * 255;
    }
  }
}

/** Each one in a canvas of its own size, because one for the whole picture would take as much memory as it. */
export function drawMarks(picture: Pixels, marks: Mark[], scale: number): void {
  for (const mark of marks) {
    if (mark.type === 'hide') continue;
    const area = areaOf(mark);
    const more = margin(mark) + 2 / scale;
    const left = Math.max(0, Math.floor((area.x - more) * scale));
    const top = Math.max(0, Math.floor((area.y - more) * scale));
    const right = Math.min(picture.width, Math.ceil((area.x + area.width + more) * scale));
    const bottom = Math.min(picture.height, Math.ceil((area.y + area.height + more) * scale));
    if (right <= left || bottom <= top) continue;
    const context = contextOf(right - left, bottom - top);
    context.setTransform(scale, 0, 0, scale, -left, -top);
    draw(context, mark);
    lay(picture, context.getImageData(0, 0, right - left, bottom - top), left, top);
  }
}
