import type { EnvStatus, ProviderId } from './provider';
import type { ModelOption, UsageLimit } from './session';
import type { AppSettings, SettingsChange } from './settings';

/** What the interface of any tool can ask the main process to do. Each tool adds its own in `shared/ipc.ts`. */
export interface PlatformApi {
  getSettings(): Promise<AppSettings>;
  updateSettings(changes: SettingsChange): Promise<AppSettings>;
  /** Whether the shortcut in the settings is active, and not taken by another program. */
  globalShortcutWorks(): Promise<boolean>;
  checkEnvironment(provider: ProviderId): Promise<EnvStatus>;
  listModels(provider: ProviderId): Promise<ModelOption[]>;
  listLimits(): Promise<Partial<Record<ProviderId, UsageLimit[]>>>;
  openExternal(url: string): Promise<void>;
  /** So the app can ask before it closes. */
  setUnsavedFiles(count: number): Promise<void>;
}

export const PLATFORM_CHANNELS = {
  getSettings: 'platform:get-settings',
  updateSettings: 'platform:update-settings',
  globalShortcutWorks: 'platform:global-shortcut-works',
  checkEnvironment: 'platform:check-environment',
  listModels: 'platform:list-models',
  listLimits: 'platform:list-limits',
  openExternal: 'platform:open-external',
  setUnsavedFiles: 'platform:unsaved-files',
} as const satisfies Record<keyof PlatformApi, string>;

export type PlatformEvent = { type: 'settings'; settings: AppSettings } | { type: 'limit'; provider: ProviderId; limit: UsageLimit };

/** Every event goes through one channel, whatever tool it is about. */
export const EVENT_CHANNEL = 'app:event';

export interface PlatformBridge extends PlatformApi {
  /** `E` are the events the caller knows of. Others also arrive, and are to be ignored. Returns a function that stops listening. */
  onEvent<E extends { type: string } = PlatformEvent>(listener: (event: E) => void): () => void;
}
