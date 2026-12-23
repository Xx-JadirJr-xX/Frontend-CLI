import type { VideoApi } from '@tool/shared/ipc';
import type { AddedMedia } from '@tool/shared/media';

declare global {
  interface AppBridge extends VideoApi {
    addDropped(files: File[]): Promise<AddedMedia>;
  }
}
