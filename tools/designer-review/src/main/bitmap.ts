import { nativeImage, type NativeImage } from 'electron';
import type { Bitmap } from './compare/picture';

/** Electron keeps blue first. */
const swapRedAndBlue = (data: Uint8Array): Uint8Array => {
  for (let at = 0; at < data.length; at += 4) [data[at], data[at + 2]] = [data[at + 2]!, data[at]!];
  return data;
};
export const toBitmap = (image: NativeImage): Bitmap => ({ ...image.getSize(), data: swapRedAndBlue(new Uint8Array(image.toBitmap())) });
export const toPng = ({ width, height, data }: Bitmap) => nativeImage.createFromBitmap(Buffer.from(swapRedAndBlue(new Uint8Array(data))), { width, height }).toPNG();
