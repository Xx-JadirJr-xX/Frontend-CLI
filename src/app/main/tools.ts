import type { StartTool } from '@platform/main/tool';
import { startIaDesktop } from '@tools/ia-desktop/main';

/** The tools that have a part in the main process. One that only works in the page does not need to be here. */
export const MAIN_TOOLS: StartTool[] = [startIaDesktop];
