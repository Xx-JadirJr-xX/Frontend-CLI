import { create } from 'zustand';
import type { ToolList, WorkstationEvent } from '@tool/shared/ipc';

export const useTools = create<ToolList>()(() => ({ tools: [], problem: null }));

export async function followTools(): Promise<void> {
  window.app.onEvent<WorkstationEvent>((event) => {
    if (event.type === 'tools') useTools.setState(event.list);
  });
  useTools.setState(await window.app.listTools());
}
