import type { DuetoApi } from '@shared/ipc';

declare global {
  interface Window {
    dueto: DuetoApi;
  }
}
