import { ipcRenderer, webUtils } from 'electron';
import { expose } from '@platform/preload/expose';
import { DROP_CHANNEL, VIDEO_CHANNELS } from '@tool/shared/ipc';

expose(VIDEO_CHANNELS, {
  // A file that the page makes up has no path, so only what the user really dropped gets through.
  addDropped: (files: File[]) => ipcRenderer.invoke(DROP_CHANNEL, files.map((file) => webUtils.getPathForFile(file)).filter(Boolean)),
});
