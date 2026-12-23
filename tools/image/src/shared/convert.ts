export const OUTPUT_FORMATS = ['jpeg', 'png', 'webp', 'avif'] as const;
export type OutputFormat = (typeof OUTPUT_FORMATS)[number];

export type InputFormat = 'png' | 'jpeg' | 'webp' | 'gif' | 'avif' | 'bmp' | 'tiff' | 'svg' | 'ico';

/** How a picture is written. */
export interface EncodeOptions {
  format: OutputFormat;
  /** 1 to 100. Has no effect when `lossless` has. */
  quality: number;
  /** Only PNG and WebP can. A PNG that is not lossless has at most 256 colours. */
  lossless: boolean;
  /** Keeps date, camera, place and authorship. Never the thumbnail inside the file. */
  keepDetails: boolean;
  /** What shows through transparent areas in JPEG, which has none. `#rrggbb`. */
  background: string;
}

export interface ConvertOptions extends EncodeOptions {
  /** The picture is reduced to fit, never enlarged. A drawing in SVG takes exactly this size. */
  maxWidth: number | null;
  maxHeight: number | null;
}

export interface OutputOptions {
  /** See `fileName`. */
  name: string;
  /** Next to each original, or in the folder the user picked. */
  place: 'beside' | 'folder';
}

interface FormatInfo {
  label: string;
  extension: string;
  /** Good for a photo, with no difference to be seen at a normal size. */
  quality: number;
  lossless: 'optional' | 'never';
}

export const FORMATS: Record<OutputFormat, FormatInfo> = {
  jpeg: { label: 'JPEG', extension: 'jpg', quality: 80, lossless: 'never' },
  png: { label: 'PNG', extension: 'png', quality: 90, lossless: 'optional' },
  webp: { label: 'WebP', extension: 'webp', quality: 80, lossless: 'optional' },
  avif: { label: 'AVIF', extension: 'avif', quality: 60, lossless: 'never' },
};

/** What changes with the format. The rest of the choices stay. */
export const forFormat = (format: OutputFormat): Pick<EncodeOptions, 'format' | 'quality' | 'lossless'> => ({
  format,
  quality: FORMATS[format].quality,
  lossless: format === 'png',
});

export const DEFAULT_OPTIONS: ConvertOptions = { ...forFormat('webp'), keepDetails: false, background: '#ffffff', maxWidth: null, maxHeight: null };

export const DEFAULT_OUTPUT: OutputOptions = { name: '{nome}', place: 'folder' };
