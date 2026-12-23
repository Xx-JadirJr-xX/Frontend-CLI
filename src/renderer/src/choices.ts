import type { ProviderId } from '@shared/provider';
import type { SessionSettings } from '@shared/session';

export interface Choices {
  provider: ProviderId;
  cwd: string | null;
  isolate: boolean;
  settings: Record<ProviderId, SessionSettings>;
}

const STORAGE_KEY = 'ia-desktop.last-choices';
const initial: SessionSettings = { model: null, effort: null, permission: 'ask' };

/** What the user picked last time, so starting a conversation takes one step. */
export function loadChoices(): Choices {
  const fallback: Choices = { provider: 'claude', cwd: null, isolate: false, settings: { claude: initial, codex: initial } };
  try {
    return { ...fallback, ...(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') as Partial<Choices>) };
  } catch {
    return fallback;
  }
}

export function saveChoices(choices: Choices): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(choices));
}
