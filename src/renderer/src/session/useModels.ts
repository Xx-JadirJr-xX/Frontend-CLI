import { useEffect, useState } from 'react';
import type { ProviderId } from '@shared/provider';
import type { ModelOption } from '@shared/session';

/** The main process keeps the list, so asking again is cheap. */
export function useModels(provider: ProviderId, enabled = true): ModelOption[] {
  const [models, setModels] = useState<ModelOption[]>([]);
  useEffect(() => {
    let current = true;
    setModels([]);
    if (enabled) {
      window.dueto.listModels(provider).then(
        (list) => current && setModels(list),
        // Without the list the CLI's default model still works.
        () => {},
      );
    }
    return () => {
      current = false;
    };
  }, [provider, enabled]);
  return models;
}
