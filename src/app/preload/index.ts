import { contextBridge, ipcRenderer, webUtils, type IpcRendererEvent } from 'electron';
import { EVENT_CHANNEL, PLATFORM_CHANNELS } from '@platform/shared/ipc';
import { ATTACH_PATH_CHANNEL, IA_DESKTOP_CHANNELS } from '@tools/ia-desktop/shared/ipc';

/** Every channel the page can use. A new tool adds its own here. */
const CHANNELS = { ...PLATFORM_CHANNELS, ...IA_DESKTOP_CHANNELS };

contextBridge.exposeInMainWorld('app', {
  ...Object.fromEntries(Object.entries(CHANNELS).map(([method, channel]) => [method, (...args: unknown[]) => ipcRenderer.invoke(channel, ...args)])),
  // The page can hold a `File` only if the user gave it. Its path never gets there.
  async attachFile(file: File) {
    const path = webUtils.getPathForFile(file);
    return path ? ipcRenderer.invoke(ATTACH_PATH_CHANNEL, path) : null;
  },
  onEvent(listener: (event: unknown) => void) {
    const handler = (_: IpcRendererEvent, event: unknown) => listener(event);
    ipcRenderer.on(EVENT_CHANNEL, handler);
    return () => ipcRenderer.off(EVENT_CHANNEL, handler);
  },
});
