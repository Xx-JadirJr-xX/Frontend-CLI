import { create } from 'zustand';
import { isReadyTool, type ToolId } from '@platform/shared/tools';
import { attempt } from './notices';
import { updateSettings, useSettings } from './settings/useSettings';

interface Navigation {
  /** The tool on the screen. null is the start screen. */
  tool: ToolId | null;
  /** Those opened since the program started. They stay as the user left them. */
  opened: ToolId[];
}

export const useNavigation = create<Navigation>()(() => ({ tool: null, opened: [] }));

const go = (tool: ToolId | null) => useNavigation.setState(({ opened }) => ({ tool, opened: tool && !opened.includes(tool) ? [...opened, tool] : opened }));

/** Goes to a tool, or to the start screen. The next time the program opens, it opens there. */
export function openTool(tool: ToolId | null): void {
  if (useNavigation.getState().tool === tool) return;
  go(tool);
  attempt(updateSettings({ lastTool: tool }));
}

/** Where the user left off. */
export function restoreTool(): void {
  const { lastTool } = useSettings.getState();
  go(isReadyTool(lastTool) ? lastTool : null);
}
