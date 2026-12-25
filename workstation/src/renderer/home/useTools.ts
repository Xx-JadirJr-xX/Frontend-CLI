import { create } from 'zustand';
import type { RunningTools, WorkstationEvent } from '@tool/shared/ipc';

export const useTools = create<{ running: RunningTools }>()(() => ({ running: {} }));

export async function followTools(): Promise<void> {
  window.app.onEvent<WorkstationEvent>((event) => {
    if (event.type === 'tools') useTools.setState({ running: event.running });
  });
  useTools.setState({ running: await window.app.runningTools() });
}
