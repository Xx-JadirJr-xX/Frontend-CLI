import type { BrowserWindow } from 'electron';
import type { ProviderId } from '@platform/shared/provider';
import type { AgentProvider } from './providers/types';
import type { SettingsFile } from './settings';

/** What the app gives to the part of a tool that runs in the main process. */
export interface ToolHost {
  window(): BrowserWindow | null;
  /** Brings the window to the front, from wherever it is. */
  showWindow(): void;
  settings: SettingsFile;
  /** The CLIs of the AIs, ready to start conversations. */
  providers: Record<ProviderId, AgentProvider>;
  /** The folder for what the tool keeps. */
  userData: string;
  broadcast<E extends { type: string }>(event: E): void;
  /** Answers what the interface asks. Only the app's own page gets an answer. */
  register<Api extends object>(channels: Record<keyof Api & string, string>, api: Api): void;
}

export interface RunningTool {
  /** What the tool adds to the menu of the icon next to the clock. */
  tray?: { label: string; click: () => void }[];
  /** Leaves nothing running behind. */
  dispose(): Promise<void>;
}

export type StartTool = (host: ToolHost) => RunningTool;
