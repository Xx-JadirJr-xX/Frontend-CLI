import { create } from 'zustand';
import { DEFAULT_SETTINGS, type AppSettings, type SettingsChange } from '@platform/shared/settings';

export const useSettings = create<AppSettings>()(() => DEFAULT_SETTINGS);

export async function updateSettings(changes: SettingsChange): Promise<void> {
  useSettings.setState(await window.app.updateSettings(changes));
}

/** Reads them once and follows them from then on. */
export async function followSettings(): Promise<void> {
  window.app.onEvent((event) => {
    if (event.type === 'settings') useSettings.setState(event.settings);
  });
  useSettings.setState(await window.app.getSettings());
}
