import type { EnvStatus, ProviderId } from './provider';
import type { ModelOption, UsageLimit } from './session';
import type { AppSettings, SettingsChange } from './settings';

/** What is going on in a tool, for whoever looks at the workstation. */
export interface Activity {
  text: string;
  tone: 'info' | 'warn';
}

/** What the interface of any app can ask the main process to do. Each tool adds its own in `shared/ipc.ts`. */
export interface PlatformApi {
  getSettings(): Promise<AppSettings>;
  updateSettings(changes: SettingsChange): Promise<AppSettings>;
  /** Whether the shortcut in the settings is active, and not taken by another program. */
  globalShortcutWorks(): Promise<boolean>;
  openExternal(url: string): Promise<void>;
  openWorkstation(): Promise<void>;
  /** So the app can ask before it closes. */
  setUnsavedFiles(count: number): Promise<void>;
  setActivity(activity: Activity | null): Promise<void>;
  /** Also asks whether the folder is trusted. null when the user gives up on either. */
  pickFolder(): Promise<string | null>;
  /** The trusted folders, the latest ones first. */
  recentFolders(): Promise<string[]>;
  /** The three below only in apps that start with `agents`. */
  checkEnvironment(provider: ProviderId): Promise<EnvStatus>;
  listModels(provider: ProviderId): Promise<ModelOption[]>;
  listLimits(): Promise<Partial<Record<ProviderId, UsageLimit[]>>>;
}

export const PLATFORM_CHANNELS = {
  getSettings: 'platform:get-settings',
  updateSettings: 'platform:update-settings',
  globalShortcutWorks: 'platform:global-shortcut-works',
  openExternal: 'platform:open-external',
  openWorkstation: 'platform:open-workstation',
  setUnsavedFiles: 'platform:unsaved-files',
  setActivity: 'platform:activity',
  pickFolder: 'platform:pick-folder',
  recentFolders: 'platform:recent-folders',
  checkEnvironment: 'platform:check-environment',
  listModels: 'platform:list-models',
  listLimits: 'platform:list-limits',
} as const satisfies Record<keyof PlatformApi, string>;

export type PlatformEvent = { type: 'settings'; settings: AppSettings } | { type: 'limit'; provider: ProviderId; limit: UsageLimit };

/** Every event goes through one channel, whatever it is about. */
export const EVENT_CHANNEL = 'app:event';

export interface PlatformBridge extends PlatformApi {
  /** `E` are the events the caller knows of. Others also arrive, and are to be ignored. Returns a function that stops listening. */
  onEvent<E extends { type: string } = PlatformEvent>(listener: (event: E) => void): () => void;
}
