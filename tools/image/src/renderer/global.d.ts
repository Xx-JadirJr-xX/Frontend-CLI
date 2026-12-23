import type { Added, ImageApi, OpenPicture } from '@tool/shared/ipc';

declare global {
  interface AppBridge extends ImageApi {
    /** Files and folders the user dropped on the window. null when they are not on the disk. */
    addDropped(files: File[]): Promise<Added | null>;
    /** Opens it in the editor, without going through the list. */
    openDropped(file: File): Promise<OpenPicture | null>;
  }
}
