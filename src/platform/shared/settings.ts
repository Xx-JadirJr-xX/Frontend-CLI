import type { ProviderId } from './provider';
import type { SessionSettings } from './session';
import type { ToolId } from './tools';

export type Theme = 'system' | 'light' | 'dark';

export interface AppSettings {
  theme: Theme;
  /** Pixels. */
  textSize: number;
  codeSize: number;
  /** Windows notifications while the app is in the background. */
  notifications: boolean;
  /** Brings the app up from any program. null turns it off. */
  globalShortcut: string | null;
  /** Closing the window leaves the app running next to the clock. */
  keepInTray: boolean;
  /** Where the user left off. null for the start screen. */
  lastTool: ToolId | null;
  /** The first-start guide has been seen. */
  welcomed: boolean;
  /** What a new conversation starts with. */
  defaults: Record<ProviderId, SessionSettings>;
}

/** Only what changed. Defaults go field by field, so two quick changes never undo each other. */
export type SettingsChange = Partial<Omit<AppSettings, 'defaults'>> & {
  defaults?: Partial<Record<ProviderId, Partial<SessionSettings>>>;
};

export const SIZE_RANGE = { min: 11, max: 20 };

const conversation: SessionSettings = { model: null, effort: null, permission: 'ask' };

export const DEFAULT_SETTINGS: AppSettings = {
  theme: 'system',
  textSize: 14,
  codeSize: 13,
  notifications: true,
  globalShortcut: 'Control+Alt+D',
  keepInTray: false,
  lastTool: null,
  welcomed: false,
  defaults: { claude: conversation, codex: conversation },
};
