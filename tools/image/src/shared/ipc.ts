import type { ConvertOptions, EncodeOptions, InputFormat, OutputOptions } from './convert';
import type { Edits } from './edits';

/** A file the user chose. Where it is stays in the main process. */
export interface Picture {
  id: string;
  name: string;
  /** Inside which of the folders that were added. Empty for a file added by itself. */
  folder: string;
  size: number;
}

export interface Added {
  /** Also the ones that were already known, under the id they had. */
  pictures: Picture[];
  /** How many those are. */
  repeated: number;
  /** The list has no room for more, and some were left out. */
  full: boolean;
  /** Names of what was gone when it was looked for. */
  missing: string[];
}

export interface PictureInfo {
  format: InputFormat;
  width: number;
  height: number;
  /** More than one in an animation, or in a document with pages. */
  frames: number;
  hasDetails: boolean;
  /** Says where the photo was taken. */
  hasPlace: boolean;
  /** WebP. */
  thumbnail: Uint8Array<ArrayBuffer>;
}

export interface Preview {
  /** PNG, in the size of the result. */
  original: Uint8Array<ArrayBuffer>;
  result: Uint8Array<ArrayBuffer>;
  width: number;
  height: number;
}

export interface BatchResult {
  done: number;
  failed: number;
  /** Bytes of the ones that were converted. */
  before: number;
  after: number;
  cancelled: boolean;
}

/** What the editor has open. */
export interface OpenPicture {
  /** Its edits are kept under this name. */
  work: string;
  name: string;
  format: InputFormat;
  width: number;
  height: number;
  /** RGBA. */
  pixels: Uint8Array<ArrayBuffer>;
  hasDetails: boolean;
  /** What had been done to it before. */
  edits: Edits | null;
}

/** An image whose edits are kept. */
export interface Work {
  id: string;
  name: string;
  changedAt: number;
  /** WebP of the result, or null when it could not be read. */
  thumbnail: Uint8Array<ArrayBuffer> | null;
}

/** A file that is ready, and has no place yet. */
export interface Prepared {
  id: string;
  size: number;
}

export interface DrawnPixels {
  width: number;
  height: number;
  /** RGBA. */
  data: Uint8Array;
}

/** What the interface can ask the main process to do, besides what the platform offers. */
export interface ImageApi {
  /** All of these are null when the user gives up. */
  pickPictures(): Promise<Added | null>;
  pickPictureFolder(): Promise<Added | null>;
  forgetPictures(ids: string[]): Promise<void>;
  describePicture(id: string): Promise<PictureInfo>;
  previewPicture(id: string, options: ConvertOptions): Promise<Preview>;
  /** The name of the folder. */
  pickDestination(): Promise<string | null>;
  /** Ends with the last file. What happens to each one comes as events. */
  convertPictures(ids: string[], options: ConvertOptions, output: OutputOptions): Promise<BatchResult>;
  cancelConversion(): Promise<void>;
  /** Shows the converted file in its folder. */
  showConverted(id: string): Promise<void>;

  /** With `id`, a file already in the list. Without, asks for one. */
  openPicture(id: string | null): Promise<OpenPicture | null>;
  /** null when there is no picture there. */
  openClipboard(): Promise<OpenPicture | null>;
  openWork(id: string): Promise<OpenPicture>;
  listWorks(): Promise<Work[]>;
  deleteWork(id: string): Promise<void>;
  /** Kept from the first change on. */
  saveEdits(work: string, edits: Edits): Promise<void>;
  saveThumbnail(work: string, thumbnail: DrawnPixels): Promise<void>;
  /** Makes the file. It waits for `saveResult`, until another one is made. */
  prepareResult(work: string, pixels: DrawnPixels, options: EncodeOptions): Promise<Prepared>;
  /** Asks where to put what was prepared, by its id. The name of the file, or null when the user gives up. */
  saveResult(id: string): Promise<string | null>;
  copyResult(pixels: DrawnPixels): Promise<void>;
}

export const IMAGE_CHANNELS = {
  pickPictures: 'image:pick-pictures',
  pickPictureFolder: 'image:pick-picture-folder',
  forgetPictures: 'image:forget-pictures',
  describePicture: 'image:describe-picture',
  previewPicture: 'image:preview-picture',
  pickDestination: 'image:pick-destination',
  convertPictures: 'image:convert-pictures',
  cancelConversion: 'image:cancel-conversion',
  showConverted: 'image:show-converted',
  openPicture: 'image:open-picture',
  openClipboard: 'image:open-clipboard',
  openWork: 'image:open-work',
  listWorks: 'image:list-works',
  deleteWork: 'image:delete-work',
  saveEdits: 'image:save-edits',
  saveThumbnail: 'image:save-thumbnail',
  prepareResult: 'image:prepare-result',
  saveResult: 'image:save-result',
  copyResult: 'image:copy-result',
} as const satisfies Record<keyof ImageApi, string>;

/** Only the preload script uses these: the paths of dropped files never reach the page. */
export const DROP_CHANNELS = { addDropped: 'image:add-dropped', openDropped: 'image:open-dropped' } as const;

export type ImageEvent =
  | { type: 'image:progress'; id: string; status: 'working' }
  | { type: 'image:progress'; id: string; status: 'done'; name: string; size: number; width: number; height: number }
  | { type: 'image:progress'; id: string; status: 'failed'; message: string };
