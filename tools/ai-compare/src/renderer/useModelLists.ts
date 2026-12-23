import { useEffect, useState } from 'react';
import { PROVIDER_IDS, isReady } from '@platform/shared/provider';
import type { Models } from './participants';
import { useApp } from './store';

/** The models of every AI ready to use, once all have answered. null until then. */
export function useModelLists(checking: boolean): Models | null {
  const statuses = useApp((state) => state.statuses);
  const ready = checking ? null : PROVIDER_IDS.filter((id) => isReady(statuses[id])).join();
  const [models, setModels] = useState<Models | null>(null);
  useEffect(() => {
    if (ready === null) return;
    let current = true;
    const ids = PROVIDER_IDS.filter((id) => ready.split(',').includes(id));
    // Without the list the CLI's default model still works.
    void Promise.all(ids.map(async (id) => [id, await window.app.listModels(id).catch(() => [])] as const)).then((lists) => current && setModels(Object.fromEntries(lists)));
    return () => {
      current = false;
    };
  }, [ready]);
  return models;
}
