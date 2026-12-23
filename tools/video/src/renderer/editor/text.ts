import type { Size } from '@tool/shared/convert';
import type { TextImage, TextItem } from '@tool/shared/project';

const LINE = 1.25;

/** Sets the font, and says where the text goes. In pixels of a frame of this size. */
function measure(context: CanvasRenderingContext2D, { text, size, font, bold, x, y }: TextItem, frame: Size) {
  const height = size * frame.height;
  context.font = `${bold ? 700 : 400} ${height}px "${font}", "Segoe UI", "Segoe UI Emoji", sans-serif`;
  const lines = text.split('\n');
  const pad = height * 0.3;
  const width = Math.max(...lines.map((line) => context.measureText(line).width)) + pad * 2;
  const all = lines.length * height * LINE + pad;
  return { lines, height, pad, box: { x: x * frame.width - width / 2, y: y * frame.height - all / 2, width, height: all } };
}

let ruler: CanvasRenderingContext2D | undefined;
/** The space that a text takes. */
export const textBox = (item: TextItem, frame: Size) => measure((ruler ??= document.createElement('canvas').getContext('2d')!), item, frame).box;

/** The preview and the finished video both come from here. Everything is in proportion to the frame. */
export function drawText(context: CanvasRenderingContext2D, item: TextItem, frame: Size): void {
  // It would be only a box with nothing in it, and it is not exported.
  if (!item.text.trim()) return;
  const { lines, height, pad, box } = measure(context, item, frame);
  context.save();
  if (item.box) {
    context.fillStyle = 'rgb(0 0 0 / 0.6)';
    context.beginPath();
    context.roundRect(box.x, box.y, box.width, box.height, height * 0.2);
    context.fill();
  } else {
    // So it can be read over any picture.
    context.shadowColor = 'rgb(0 0 0 / 0.7)';
    context.shadowBlur = height * 0.12;
    context.shadowOffsetY = height * 0.04;
  }
  context.fillStyle = item.color;
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  lines.forEach((line, index) => context.fillText(line, item.x * frame.width, box.y + pad / 2 + (index + 0.5) * height * LINE));
  context.restore();
}

/** Each text as a picture of the whole frame, for FFmpeg to put over the video. */
export async function textImages(texts: TextItem[], frame: Size): Promise<TextImage[]> {
  const images: TextImage[] = [];
  for (const item of texts) {
    const canvas = Object.assign(document.createElement('canvas'), frame);
    drawText(canvas.getContext('2d')!, item, frame);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (!blob) throw new Error('Não foi possível desenhar o texto.');
    images.push({ id: item.id, png: new Uint8Array(await blob.arrayBuffer()) });
  }
  return images;
}
