import { useSyncExternalStore } from 'react';
import type { ProviderId } from '@platform/shared/provider';
import type { SettingsChange } from '@platform/shared/settings';

export interface Choices {
  provider: ProviderId;
  cwd: string | null;
  isolate: boolean;
}

const STORAGE_KEY = 'ia-desktop.last-choices';

/** Where the user left off, so starting a conversation takes one step. */
export function loadChoices(): Choices {
  const fallback: Choices = { provider: 'claude', cwd: null, isolate: false };
  try {
    const { provider, cwd, isolate } = { ...fallback, ...(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') as Partial<Choices>) };
    return { provider, cwd, isolate };
  } catch {
    return fallback;
  }
}

export function saveChoices(choices: Choices): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(choices));
  for (const listener of listeners) listener();
}

const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};
/** The folder of the next conversation, for what is outside the screen where it is chosen. */
export const useChosenFolder = () => useSyncExternalStore(subscribe, () => loadChoices().cwd);

/** What version 0.1.0 kept here about models and permissions, once. */
export function takeOldDefaults(): SettingsChange['defaults'] | null {
  try {
    const { settings, ...rest } = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') as { settings?: SettingsChange['defaults'] };
    if (!settings) return null;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(rest));
    return settings;
  } catch {
    return null;
  }
}
