import { shell } from 'electron';
import type { Agents } from '@platform/main/agents';
import { settingsChange, type SettingsFile } from '@platform/main/settings';
import * as valid from '@platform/main/validation';
import type { PlatformApi } from '@platform/shared/ipc';
import type { ProviderId } from '@platform/shared/provider';
import type { ModelOption } from '@platform/shared/session';
import type { GlobalShortcut } from './global-shortcut';

interface Services {
  agents: Agents;
  settings: SettingsFile;
  shortcut: GlobalShortcut;
  onUnsavedFiles: (count: number) => void;
}

export function platformApi({ agents, settings, shortcut, onUnsavedFiles }: Services): PlatformApi {
  const models = new Map<ProviderId, Promise<ModelOption[]>>();
  return {
    getSettings: async () => settings.get(),
    async updateSettings(value) {
      const changes = settingsChange.parse(value);
      if (changes.globalShortcut !== undefined && !shortcut.set(changes.globalShortcut)) throw new Error('Outro programa já usa esse atalho. Escolha outro.');
      const before = settings.get().globalShortcut;
      try {
        return settings.update(changes);
      } catch (error) {
        // What was not saved does not stay active.
        if (changes.globalShortcut !== undefined) shortcut.set(before);
        throw error;
      }
    },
    globalShortcutWorks: async () => shortcut.works(settings.get().globalShortcut),
    checkEnvironment: async (provider) => agents.providers[valid.provider.parse(provider)].checkEnvironment(),
    async listModels(value) {
      const provider = valid.provider.parse(value);
      const known = models.get(provider) ?? agents.providers[provider].listModels();
      models.set(provider, known);
      return known.catch((error: unknown) => {
        models.delete(provider);
        throw error;
      });
    },
    listLimits: async () => agents.limits(),
    async openExternal(url) {
      if (!valid.isWebUrl(url)) throw new Error('Endereço não permitido.');
      await shell.openExternal(url);
    },
    setUnsavedFiles: async (count) => onUnsavedFiles(valid.unsavedCount.parse(count)),
  };
}
