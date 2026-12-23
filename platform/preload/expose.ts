import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron';
import { EVENT_CHANNEL, PLATFORM_CHANNELS } from '@platform/shared/ipc';

/** Gives the page the channels of the platform and of the app, and nothing else. `extra` is for what is not a plain call. */
export function expose(channels: Record<string, string>, extra: Record<string, unknown> = {}): void {
  contextBridge.exposeInMainWorld('app', {
    ...Object.fromEntries(Object.entries({ ...PLATFORM_CHANNELS, ...channels }).map(([method, channel]) => [method, (...args: unknown[]) => ipcRenderer.invoke(channel, ...args)])),
    ...extra,
    onEvent(listener: (event: unknown) => void) {
      const handler = (_: IpcRendererEvent, event: unknown) => listener(event);
      ipcRenderer.on(EVENT_CHANNEL, handler);
      return () => ipcRenderer.off(EVENT_CHANNEL, handler);
    },
  });
}
