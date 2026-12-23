import type { Edits } from '@tool/shared/edits';

/** Every state the edits went through. They are only descriptions, so hundreds of them take little. */
export interface History {
  steps: Edits[];
  at: number;
  /** The last step was made by this, and goes on with it: a letter after another is one step. */
  group: string | null;
}

const MAX_STEPS = 1000;

export const startHistory = (edits: Edits): History => ({ steps: [edits], at: 0, group: null });
export const present = ({ steps, at }: History): Edits => steps[at]!;
export const canUndo = ({ at }: History): boolean => at > 0;
export const canRedo = ({ at, steps }: History): boolean => at < steps.length - 1;

export function record(history: History, edits: Edits, group: string | null = null): History {
  if (JSON.stringify(edits) === JSON.stringify(present(history))) return history;
  const joins = group !== null && group === history.group && !canRedo(history) && canUndo(history);
  const before = history.steps.slice(0, history.at + (joins ? 0 : 1)).slice(-MAX_STEPS);
  return { steps: [...before, edits], at: before.length, group };
}

export const undo = (history: History): History => (canUndo(history) ? { ...history, at: history.at - 1, group: null } : history);
export const redo = (history: History): History => (canRedo(history) ? { ...history, at: history.at + 1, group: null } : history);
