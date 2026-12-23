import type { RendererTool } from '@platform/renderer/tool';
import type { ToolId } from '@platform/shared/tools';
import { iaDesktop } from '@tools/ia-desktop/renderer';

/** The tools that can be opened. Each one that is `ready` in the catalogue has to be here. */
export const RENDERER_TOOLS: Partial<Record<ToolId, RendererTool>> = { 'ia-desktop': iaDesktop };
