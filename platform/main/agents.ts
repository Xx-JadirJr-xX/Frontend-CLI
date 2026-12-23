import type { PlatformEvent } from '@platform/shared/ipc';
import type { ProviderId } from '@platform/shared/provider';
import type { UsageLimit } from '@platform/shared/session';
import { ClaudeProvider } from './providers/claude';
import { CodexProvider } from './providers/codex';
import type { AgentProvider } from './providers/types';

/** The connection with the CLIs, one for the whole program, and what is known of the user's limits. */
export function createAgents(version: string, broadcast: (event: PlatformEvent) => void) {
  const limits = new Map<ProviderId, Map<string, UsageLimit>>();
  const onLimit = (provider: ProviderId) => (limit: UsageLimit) => {
    limits.set(provider, (limits.get(provider) ?? new Map()).set(limit.label, limit));
    broadcast({ type: 'limit', provider, limit });
  };
  const providers: Record<ProviderId, AgentProvider> = { claude: new ClaudeProvider(onLimit('claude')), codex: new CodexProvider(version, onLimit('codex')) };
  return {
    providers,
    limits: () => Object.fromEntries([...limits].map(([provider, entries]) => [provider, [...entries.values()]])),
    dispose: () => Object.values(providers).forEach((provider) => provider.dispose()),
  };
}

export type Agents = ReturnType<typeof createAgents>;
export type CreateAgents = typeof createAgents;
