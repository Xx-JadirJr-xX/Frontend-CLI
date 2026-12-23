import { useCallback, useEffect, useState } from 'react';
import { PROVIDER_IDS, type EnvStatus, type ProviderId } from '@platform/shared/provider';

export interface EnvironmentState {
  statuses: Partial<Record<ProviderId, EnvStatus>>;
  checking: boolean;
  refresh: () => Promise<void>;
}

function failed(provider: ProviderId, reason: unknown): EnvStatus {
  return {
    provider,
    installed: false,
    path: null,
    version: null,
    auth: 'unknown',
    authMethod: null,
    warnings: [],
    error: reason instanceof Error ? reason.message : String(reason),
  };
}

export function useEnvironment(): EnvironmentState {
  const [statuses, setStatuses] = useState<EnvironmentState['statuses']>({});
  const [checking, setChecking] = useState(true);

  const refresh = useCallback(async () => {
    setChecking(true);
    await Promise.all(
      PROVIDER_IDS.map(async (id) => {
        const status = await window.app.checkEnvironment(id).catch((error: unknown) => failed(id, error));
        setStatuses((current) => ({ ...current, [id]: status }));
      }),
    );
    setChecking(false);
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return { statuses, checking, refresh };
}
