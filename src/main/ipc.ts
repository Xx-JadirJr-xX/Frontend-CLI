import { ipcMain, shell, type IpcMainInvokeEvent } from 'electron';
import { CHANNELS, type DuetoApi } from '@shared/ipc';
import { PROVIDER_IDS, type ProviderId } from '@shared/provider';
import { checkEnvironment } from './providers/environment';

export function assertProvider(value: unknown): asserts value is ProviderId {
  if (!PROVIDER_IDS.includes(value as ProviderId)) throw new Error('Provedor desconhecido.');
}

export function isWebUrl(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  try {
    return ['https:', 'http:'].includes(new URL(value).protocol);
  } catch {
    return false;
  }
}

/** Registers every API method, accepting calls only from the app's own window. */
export function registerIpc(isTrusted: (event: IpcMainInvokeEvent) => boolean): void {
  const api: DuetoApi = {
    async checkEnvironment(provider) {
      assertProvider(provider);
      return checkEnvironment(provider);
    },
    async openExternal(url) {
      if (!isWebUrl(url)) throw new Error('Endereço não permitido.');
      await shell.openExternal(url);
    },
  };

  for (const [method, channel] of Object.entries(CHANNELS)) {
    const handler = api[method as keyof DuetoApi] as (...args: unknown[]) => Promise<unknown>;
    ipcMain.handle(channel, (event, ...args: unknown[]) => {
      if (!isTrusted(event)) throw new Error('Origem não autorizada.');
      return handler(...args);
    });
  }
}
