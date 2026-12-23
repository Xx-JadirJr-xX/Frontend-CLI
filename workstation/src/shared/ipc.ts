import type { Activity } from '@platform/shared/ipc';
import type { ToolId } from '@platform/shared/tools';

export interface ToolState {
  id: ToolId;
  /** null when it is not on this computer. `local` is one built from the source code, in development. */
  installed: string | null;
  /** The newest version for this workstation. null when there is none, or when it could not be asked. */
  available: { version: string; size: number } | null;
  /** From 0 to 1 while it is on its way. */
  progress: number | null;
  /** undefined when it is closed. */
  running?: Activity | null;
}

export interface ToolList {
  tools: ToolState[];
  /** Why the catalogue could not be read, when it could not. */
  problem: string | null;
}

export interface WorkstationApi {
  listTools(): Promise<ToolList>;
  /** Asks again what there is to download. */
  refreshCatalog(): Promise<void>;
  /** Downloads and installs the newest version, also over an older one. */
  installTool(id: ToolId): Promise<void>;
  cancelInstall(id: ToolId): Promise<void>;
  /** What the user did in the tool stays on the computer. */
  uninstallTool(id: ToolId): Promise<void>;
  openTool(id: ToolId): Promise<void>;
}

export const WORKSTATION_CHANNELS = {
  listTools: 'workstation:list-tools',
  refreshCatalog: 'workstation:refresh-catalog',
  installTool: 'workstation:install-tool',
  cancelInstall: 'workstation:cancel-install',
  uninstallTool: 'workstation:uninstall-tool',
  openTool: 'workstation:open-tool',
} as const satisfies Record<keyof WorkstationApi, string>;

export type WorkstationEvent = { type: 'tools'; list: ToolList };
