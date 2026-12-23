import type { Adjust } from '../edits';
import { blur } from './blur';
import type { Pixels } from './index';

const toLinear = (value: number) => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
const fromLinear = (value: number) => (value <= 0.0031308 ? value * 12.92 : 1.055 * value ** (1 / 2.4) - 0.055);

/** How much of each colour the eye sees as light. */
const LUMA = [0.2126, 0.7152, 0.0722] as const;

/** At the end of the control, in points for each thousand of the longest side. */
const MAX_BLUR = 20;
/** The width of the edges that are made sharper. */
const SHARP_SIGMA = 1;

/** What each of the 256 values of a channel becomes. `gain` is the light that comes in. */
function curve(gain: number, contrast: number): Float32Array {
  const slope = contrast >= 0 ? 1 + (contrast / 100) * 1.5 : 1 + contrast / 125;
  return Float32Array.from({ length: 256 }, (_, value) => {
    const lit = fromLinear(Math.min(1, toLinear(value / 255) * gain));
    // Around the middle, and not around black, so the picture does not get darker as a whole.
    return Math.min(1, Math.max(0, (lit - 0.5) * slope + 0.5)) * 255;
  });
}

function adjustColors(data: Uint8ClampedArray, { brightness, contrast, saturation, temperature }: Adjust): void {
  const light = 2 ** (brightness / 50);
  const warmth = temperature / 100;
  const red = curve(light * 2 ** (warmth * 0.5), contrast);
  const green = curve(light, contrast);
  const blue = curve(light * 2 ** (-warmth * 0.7), contrast);
  const strength = saturation >= 0 ? 1 + (saturation / 100) * 1.5 : 1 + saturation / 100;
  for (let at = 0; at < data.length; at += 4) {
    const r = red[data[at]!]!;
    const g = green[data[at + 1]!]!;
    const b = blue[data[at + 2]!]!;
    const grey = r * LUMA[0] + g * LUMA[1] + b * LUMA[2];
    data[at] = grey + (r - grey) * strength;
    data[at + 1] = grey + (g - grey) * strength;
    data[at + 2] = grey + (b - grey) * strength;
  }
}

function sharpen(picture: Pixels, amount: number, sigma: number): void {
  const { data } = picture;
  const soft = { ...picture, data: data.slice() };
  blur(soft, sigma);
  for (let at = 0; at < data.length; at += 4) {
    for (let i = at; i < at + 3; i++) data[i] = data[i]! + (data[i]! - soft.data[i]!) * amount;
  }
}

/** Changes the picture it is given. `scale` is its size compared with the real one. */
export function applyAdjust(picture: Pixels, adjust: Adjust, scale = 1): void {
  if (adjust.brightness || adjust.contrast || adjust.saturation || adjust.temperature) adjustColors(picture.data, adjust);
  if (adjust.blur > 0) blur(picture, ((adjust.blur / 100) ** 2 * MAX_BLUR * Math.max(picture.width, picture.height)) / 1000);
  if (adjust.sharpness > 0) sharpen(picture, (adjust.sharpness / 100) * 2, SHARP_SIGMA * scale);
}
