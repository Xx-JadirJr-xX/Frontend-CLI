import { contextBridge, ipcRenderer, webUtils, type IpcRendererEvent } from 'electron';
import type { Attachment } from '@shared/session';
import { ATTACH_PATH_CHANNEL, CHANNELS, EVENT_CHANNEL, type AppEvent, type AppApi, type AppBridge } from '@shared/ipc';

const api = Object.fromEntries(
  Object.entries(CHANNELS).map(([method, channel]) => [
    method,
    (...args: unknown[]) => ipcRenderer.invoke(channel, ...args),
  ]),
) as unknown as AppApi;

const bridge: AppBridge = {
  ...api,
  async attachFile(file) {
    const path = webUtils.getPathForFile(file);
    return path ? ((await ipcRenderer.invoke(ATTACH_PATH_CHANNEL, path)) as Attachment) : null;
  },
  onEvent(listener) {
    const handler = (_: IpcRendererEvent, event: AppEvent) => listener(event);
    ipcRenderer.on(EVENT_CHANNEL, handler);
    return () => ipcRenderer.off(EVENT_CHANNEL, handler);
  },
};

contextBridge.exposeInMainWorld('app', bridge);
