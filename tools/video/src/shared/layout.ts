// Where each clip is in the frame. The preview and the finished video follow the same numbers.
import { even, type Size } from './convert';
import type { Clip } from './project';

export interface Box extends Size {
  x: number;
  y: number;
}

/** The video once turned. */
export const turned = ({ width, height }: Size, { rotation }: Pick<Clip, 'rotation'>): Size => (rotation % 180 === 0 ? { width, height } : { width: height, height: width });

export interface Placement {
  /** What is kept of the turned video, in its pixels. */
  crop: Box;
  /** Where that goes in the frame: as large as it fits, in the middle. */
  target: Box;
}

export function placeInFrame(video: Size, clip: Pick<Clip, 'rotation' | 'crop'>, frame: Size): Placement {
  const whole = turned(video, clip);
  const part = clip.crop ?? { x: 0, y: 0, width: 1, height: 1 };
  const width = Math.min(whole.width, even(part.width * whole.width));
  const height = Math.min(whole.height, even(part.height * whole.height));
  const crop = { width, height, x: Math.min(whole.width - width, Math.round(part.x * whole.width)), y: Math.min(whole.height - height, Math.round(part.y * whole.height)) };
  const scale = Math.min(frame.width / crop.width, frame.height / crop.height);
  const size = { width: Math.min(frame.width, even(crop.width * scale)), height: Math.min(frame.height, even(crop.height * scale)) };
  return { crop, target: { ...size, x: Math.round((frame.width - size.width) / 2), y: Math.round((frame.height - size.height) / 2) } };
}
