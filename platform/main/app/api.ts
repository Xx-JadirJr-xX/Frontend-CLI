import { shell, type BrowserWindow } from 'electron';
import type { PlatformApi } from '@platform/shared/ipc';
import type { ProviderId } from '@platform/shared/provider';
import type { ModelOption } from '@platform/shared/session';
import type { Agents } from '../agents';
import { pickFolder, type Folders } from '../folders';
import { settingsChange, type SettingsFile } from '../settings';
import * as valid from '../validation';
import type { GlobalShortcut } from './global-shortcut';
import { openWorkstation } from './programs';
import type { Presence } from './running';

interface Services {
  window: () => BrowserWindow | null;
  settings: SettingsFile;
  folders: Folders;
  presence: Presence;
  /** null in an app that has no use for the AIs. */
  agents: Agents | null;
  /** null in an app that does not stay in the background. */
  shortcut: GlobalShortcut | null;
  onUnsavedFiles: (count: number) => void;
}

export function platformApi({ window, settings, folders, presence, agents, shortcut, onUnsavedFiles }: Services): PlatformApi {
  const models = new Map<ProviderId, Promise<ModelOption[]>>();
  const provider = (value: unknown) => {
    if (!agents) throw new Error('Esta ferramenta não usa as IAs.');
    return agents.providers[valid.provider.parse(value)];
  };
  return {
    getSettings: async () => settings.get(),
    async updateSettings(value) {
      const changes = settingsChange.parse(value);
      if (!shortcut || changes.globalShortcut === undefined) return settings.update(changes);
      if (!shortcut.set(changes.globalShortcut)) throw new Error('Outro programa já usa esse atalho. Escolha outro.');
      const before = settings.get().globalShortcut;
      try {
        return settings.update(changes);
      } catch (error) {
        // What was not saved does not stay active.
        shortcut.set(before);
        throw error;
      }
    },
    globalShortcutWorks: async () => shortcut?.works(settings.get().globalShortcut) ?? false,
    async openExternal(url) {
      if (!valid.isWebUrl(url)) throw new Error('Endereço não permitido.');
      await shell.openExternal(url);
    },
    openWorkstation: async () => openWorkstation(),
    setUnsavedFiles: async (count) => onUnsavedFiles(valid.unsavedCount.parse(count)),
    setActivity: async (activity) => presence.set(valid.activity.nullable().parse(activity)),
    pickFolder: () => pickFolder(folders, window()),
    recentFolders: async () => folders.recent(),
    checkEnvironment: async (value) => provider(value).checkEnvironment(),
    async listModels(value) {
      const chosen = provider(value);
      const known = models.get(chosen.id) ?? chosen.listModels();
      models.set(chosen.id, known);
      return known.catch((error: unknown) => {
        models.delete(chosen.id);
        throw error;
      });
    },
    listLimits: async () => agents?.limits() ?? {},
  };
}
