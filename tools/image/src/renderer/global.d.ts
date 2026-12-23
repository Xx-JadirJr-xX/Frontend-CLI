import type { Added, ImageApi } from '@tool/shared/ipc';

declare global {
  interface AppBridge extends ImageApi {
    /** Files and folders the user dropped on the window. null when they are not on the disk. */
    addDropped(files: File[]): Promise<Added | null>;
  }
}
