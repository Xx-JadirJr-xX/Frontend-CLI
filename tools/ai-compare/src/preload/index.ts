import { ipcRenderer, webUtils } from 'electron';
import { expose } from '@platform/preload/expose';
import { AI_COMPARE_CHANNELS, ATTACH_PATH_CHANNEL } from '@tool/shared/ipc';

expose(AI_COMPARE_CHANNELS, {
  // The page can hold a `File` only if the user gave it. Its path never gets there.
  async attachFile(file: File) {
    const path = webUtils.getPathForFile(file);
    return path ? ipcRenderer.invoke(ATTACH_PATH_CHANNEL, path) : null;
  },
});
