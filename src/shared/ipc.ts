import type { EnvStatus, ProviderId } from './provider';

/** Everything the interface can ask the main process to do. */
export interface DuetoApi {
  checkEnvironment(provider: ProviderId): Promise<EnvStatus>;
  openExternal(url: string): Promise<void>;
}

export const CHANNELS = {
  checkEnvironment: 'env:check',
  openExternal: 'shell:open-external',
} as const satisfies Record<keyof DuetoApi, string>;
