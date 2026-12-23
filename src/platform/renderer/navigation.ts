import { create } from 'zustand';
import { isReadyTool, type ToolId } from '@platform/shared/tools';
import { attempt } from './notices';
import { updateSettings, useSettings } from './settings/useSettings';

/** Which tool is on the screen. null is the start screen. */
export const useNavigation = create<{ tool: ToolId | null }>()(() => ({ tool: null }));

/** Goes to a tool, or to the start screen. The next time the program opens, it opens there. */
export function openTool(tool: ToolId | null): void {
  if (useNavigation.getState().tool === tool) return;
  useNavigation.setState({ tool });
  attempt(updateSettings({ lastTool: tool }));
}

/** Where the user left off. */
export function restoreTool(): void {
  const { lastTool } = useSettings.getState();
  useNavigation.setState({ tool: isReadyTool(lastTool) ? lastTool : null });
}
