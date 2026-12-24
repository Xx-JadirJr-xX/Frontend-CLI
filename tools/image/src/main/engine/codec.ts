// Everything that opens or writes a picture. Runs in the process of the engine, and in the unit tests.
import sharp, { type Metadata, type Sharp } from 'sharp';
import type { ConvertOptions, EncodeOptions, InputFormat } from '@tool/shared/convert';
import { readBmp, readIco } from './bitmap';
import { detectFormat } from './detect';
import { hasDetails, hasPlace, readDetails, type Details } from './details';
import { ImageError } from './errors';

/** What the largest cameras make, with room to spare. One billion bytes when open. */
export const MAX_PIXELS = 268_000_000;
/** The editor keeps several copies in memory. */
export const MAX_EDITOR_PIXELS = 100_000_000;

/** No side can be longer than this in a file of these formats. */
const LONGEST_SIDE = { webp: 16_383, jpeg: 65_535, avif: 16_384, png: Infinity };

/** Drawings are made for screens, where a point has this size. */
const SVG_DENSITY = 72;
const MAX_SVG_DENSITY = 72_000;

/** Whether an SVG writes something. */
const hasText = (data: Buffer) => /<(?:\w+:)?text[\s>]/.test(data.toString(data.subarray(0, 4).includes(0) ? 'utf16le' : 'latin1').replace(/<!--[\s\S]*?-->/g, ''));

// Pictures are opened once. Keeping them would only take memory.
sharp.cache(false);

export interface Description {
  format: InputFormat;
  width: number;
  height: number;
  /** More than one frame or page. */
  frames: number;
  hasDetails: boolean;
  hasPlace: boolean;
}

export interface Encoded {
  data: Buffer;
  width: number;
  height: number;
}

interface Source {
  image: Sharp;
  info: Description;
  details: Details;
}

const isTurned = ({ orientation = 1 }: Metadata) => orientation >= 5;

/** `fit` is the size a drawing is made for: enlarging it later would blur it. */
async function open(data: Buffer, { animated = false, maxPixels = MAX_PIXELS, fit }: { animated?: boolean; maxPixels?: number; fit?: { maxWidth: number | null; maxHeight: number | null } } = {}): Promise<Source> {
  const format = detectFormat(data);
  if (format === 'bmp' || format === 'ico') {
    const bitmap = format === 'bmp' ? readBmp(data, maxPixels) : readIco(data, maxPixels);
    if ('png' in bitmap) {
      const inside = await open(bitmap.png, { maxPixels });
      return { ...inside, info: { ...inside.info, format } };
    }
    const { width, height } = bitmap;
    return { image: sharp(bitmap.data, { raw: { width, height, channels: 4 }, limitInputPixels: maxPixels }), info: { format, width, height, frames: 1, hasDetails: false, hasPlace: false }, details: {} };
  }
  const input = { failOn: 'error' as const, limitInputPixels: maxPixels };
  // Only the beginning of the file is read here, so there is no limit yet: this way the message can say the size.
  const metadata = await sharp(data, { ...input, limitInputPixels: false }).metadata();
  const { width, height, pages = 1 } = metadata;
  if (!width || !height) throw new ImageError('Não foi possível saber o tamanho desta imagem.');
  if (width * height > maxPixels) throw new ImageError(`A imagem tem ${Math.round((width * height) / 1_000_000)} megapixels. O máximo é ${Math.round(maxPixels / 1_000_000)}.`);
  const details = readDetails(metadata.exif);
  const turned = isTurned(metadata);
  const info: Description = { format, width: turned ? height : width, height: turned ? width : height, frames: pages, hasDetails: hasDetails(details), hasPlace: hasPlace(details) };
  if (format === 'svg') {
    // The version of sharp that runs there would leave them out without a word.
    if (process.platform === 'linux' && hasText(data)) throw new ImageError('Este SVG tem textos, que a Imagem ainda não desenha no Linux. Transforme-os em curvas no programa que o criou.');
    const scale = fit && (fit.maxWidth || fit.maxHeight) ? Math.min((fit.maxWidth ?? Infinity) / width, (fit.maxHeight ?? Infinity) / height) : 1;
    const density = Math.min(MAX_SVG_DENSITY, Math.max(1, SVG_DENSITY * scale));
    return { image: sharp(data, { ...input, density }), info, details };
  }
  // Its details would cost the time of each frame, and hardly any animation has them.
  // The pages of a document are not the frames of an animation.
  if (animated && pages > 1 && (format === 'gif' || format === 'webp')) return { image: sharp(data, { ...input, animated: true }), info, details: {} };
  // The camera only says which side is up. From here on the pixels are in their place.
  return { image: sharp(data, input).autoOrient(), info, details };
}

/**
 * Only the pixels, and the details written from scratch. The library says it ignores what came with the
 * original, but the thumbnail inside the photo would still go along.
 */
async function withDetails(image: Sharp, details: Details): Promise<Sharp> {
  const { data, info } = await image.raw({ depth: 'uchar' }).toBuffer({ resolveWithObject: true });
  const { width, height, channels } = info;
  return sharp(data, { raw: { width, height, channels }, limitInputPixels: false }).toColourspace('srgb').withExif(details);
}

async function encode(image: Sharp, options: EncodeOptions, details: Details): Promise<Sharp> {
  const { format, quality, lossless, keepDetails, background } = options;
  // Everything is in sRGB from here on, which every program shows alike.
  let result = image.toColourspace('srgb');
  if (keepDetails && hasDetails(details)) result = await withDetails(result, details);
  if (format === 'jpeg') return result.flatten({ background }).jpeg({ quality, mozjpeg: true });
  if (format === 'webp') return result.webp({ quality, lossless, effort: 4 });
  if (format === 'avif') return result.avif({ quality, effort: 3 });
  return result.png(lossless ? { compressionLevel: 9 } : { palette: true, quality, effort: 7 });
}

async function write(image: Sharp, options: EncodeOptions, details: Details): Promise<Encoded> {
  try {
    const { data, info } = await (await encode(image, options, details)).toBuffer({ resolveWithObject: true });
    // In an animation the frames come one under the other.
    return { data, width: info.width, height: info.pageHeight ?? info.height };
  } catch (error) {
    if (error instanceof Error && /too large for the/i.test(error.message)) throw new ImageError(`Neste formato, nenhum lado pode passar de ${LONGEST_SIDE[options.format]} pixels. Defina um tamanho máximo.`);
    throw error;
  }
}

function shrink(image: Sharp, { maxWidth, maxHeight }: Pick<ConvertOptions, 'maxWidth' | 'maxHeight'>): Sharp {
  if (!maxWidth && !maxHeight) return image;
  return image.resize({ width: maxWidth ?? undefined, height: maxHeight ?? undefined, fit: 'inside', withoutEnlargement: true });
}

/** Only WebP keeps an animation. The others get the first frame. */
const keepsMotion = (options: EncodeOptions) => options.format === 'webp';

export async function convert(data: Buffer, options: ConvertOptions): Promise<Encoded> {
  const { image, details } = await open(data, { animated: keepsMotion(options), fit: options });
  return write(shrink(image, options), options, details);
}

/** The result, and the original in the same size and without loss, to be seen side by side. */
export async function preview(data: Buffer, options: ConvertOptions): Promise<{ original: Buffer; result: Encoded }> {
  const result = await convert(data, options);
  const { image } = await open(data, { fit: options });
  const original = await shrink(image, options).toColourspace('srgb').png({ compressionLevel: 1 }).toBuffer();
  return { original, result };
}

export async function describe(data: Buffer, side: number): Promise<Description & { thumbnail: Buffer }> {
  const { image, info } = await open(data, { fit: { maxWidth: side, maxHeight: side } });
  const thumbnail = await image.resize({ width: side, height: side, fit: 'inside', withoutEnlargement: true }).toColourspace('srgb').webp({ quality: 75, effort: 0 }).toBuffer();
  return { ...info, thumbnail };
}

export interface Pixels {
  width: number;
  height: number;
  /** RGBA. */
  data: Buffer;
}

/** The picture as the editor uses it. */
export async function decode(data: Buffer): Promise<Pixels & Pick<Description, 'format' | 'hasDetails'>> {
  const { image, info: about } = await open(data, { maxPixels: MAX_EDITOR_PIXELS });
  const { data: pixels, info } = await image.toColourspace('srgb').ensureAlpha().raw({ depth: 'uchar' }).toBuffer({ resolveWithObject: true });
  return { width: info.width, height: info.height, data: pixels, format: about.format, hasDetails: about.hasDetails };
}

/** Writes what the editor drew. `original` is where the details of the photo come from. */
export async function encodePixels({ width, height, data }: Pixels, options: EncodeOptions, original: Buffer): Promise<Encoded> {
  const details = options.keepDetails ? (await open(original)).details : {};
  const image = sharp(data, { raw: { width, height, channels: 4 }, limitInputPixels: false });
  // A channel that says nothing makes the file larger.
  const { isOpaque } = await image.clone().stats();
  return write(isOpaque ? image.removeAlpha() : image, options, details);
}
