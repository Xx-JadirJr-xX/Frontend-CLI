import { ipcMain, type BrowserWindow, type IpcMainInvokeEvent } from 'electron';

/** Answers the calls of an interface, one channel for each method. `window` is the only one that is heard. */
export function registerApi<Api extends object>(window: () => BrowserWindow | null, channels: Record<keyof Api & string, string>, api: Api): void {
  const isTrusted = (event: IpcMainInvokeEvent) => event.senderFrame === window()?.webContents.mainFrame;
  for (const [method, channel] of Object.entries<string>(channels)) {
    const handler = api[method as keyof Api] as (...args: unknown[]) => Promise<unknown>;
    ipcMain.handle(channel, (event, ...args: unknown[]) => {
      if (!isTrusted(event)) throw new Error('Origem não autorizada.');
      return handler(...args);
    });
  }
}
