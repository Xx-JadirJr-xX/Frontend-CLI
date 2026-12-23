import { useEffect } from 'react';
import type { Activity } from '@platform/shared/ipc';

/** Tells the workstation what is going on here, such as "2 conversas trabalhando". null when nothing is. */
export function useActivity(activity: Activity | null): void {
  const { text, tone } = activity ?? {};
  useEffect(() => {
    void window.app.setActivity(text && tone ? { text, tone } : null);
  }, [text, tone]);
}
