import { nativeImage } from 'electron';

/** Larger pictures are reduced by the models anyway. */
const MAX_SIDE = 2000;

/** Claude refuses images with a longer side. Pictures of whole pages often have one. */
const REFUSED_SIDE = 8000;

export function shrinkImage(data: Buffer, tooHeavy: boolean): Buffer | null {
  const image = nativeImage.createFromBuffer(data);
  if (image.isEmpty()) return null;
  const { width, height } = image.getSize();
  if (!tooHeavy && Math.max(width, height) <= REFUSED_SIDE) return null;
  const scale = Math.min(1, MAX_SIDE / Math.max(width, height));
  return image.resize({ width: Math.round(width * scale), height: Math.round(height * scale), quality: 'best' }).toJPEG(88);
}
