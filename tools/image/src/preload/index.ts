import { ipcRenderer, webUtils } from 'electron';
import { expose } from '@platform/preload/expose';
import { DROP_CHANNEL, IMAGE_CHANNELS } from '@tool/shared/ipc';

expose(IMAGE_CHANNELS, {
  // The page can hold a `File` only if the user gave it. Its path never gets there.
  async addDropped(files: File[]) {
    const paths = files.map((file) => webUtils.getPathForFile(file)).filter(Boolean);
    return paths.length ? ipcRenderer.invoke(DROP_CHANNEL, paths) : null;
  },
});
