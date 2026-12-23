import { nativeImage } from 'electron';

/** Larger pictures are reduced by the models anyway. */
const MAX_SIDE = 2000;

export function shrinkImage(data: Buffer): Buffer | null {
  const image = nativeImage.createFromBuffer(data);
  if (image.isEmpty()) return null;
  const { width, height } = image.getSize();
  const scale = Math.min(1, MAX_SIDE / Math.max(width, height));
  return image.resize({ width: Math.round(width * scale), height: Math.round(height * scale), quality: 'best' }).toJPEG(88);
}
