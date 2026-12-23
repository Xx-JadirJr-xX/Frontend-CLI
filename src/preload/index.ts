import { contextBridge, ipcRenderer } from 'electron';
import { CHANNELS, type DuetoApi } from '@shared/ipc';

const api = Object.fromEntries(
  Object.entries(CHANNELS).map(([method, channel]) => [
    method,
    (...args: unknown[]) => ipcRenderer.invoke(channel, ...args),
  ]),
) as unknown as DuetoApi;

contextBridge.exposeInMainWorld('dueto', api);
