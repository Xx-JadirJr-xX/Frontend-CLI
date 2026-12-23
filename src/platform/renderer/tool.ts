import type { ComponentType } from 'react';

/** The part of a tool that runs in the page. */
export interface RendererTool {
  /** Fills the window. Begins with a `ToolFrame`, which brings the title bar, the palette and the shortcuts. */
  Screen: ComponentType;
  /** Runs once when the program opens, before anything is on the screen, for what goes on while the tool is closed. */
  start?: () => Promise<void>;
  /** What is going on in the tool, for the start screen. A hook, called on every draw. */
  useActivity?: () => { text: string; tone?: 'warn' } | null;
}
