import type { ProviderId } from '@shared/provider';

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
}
