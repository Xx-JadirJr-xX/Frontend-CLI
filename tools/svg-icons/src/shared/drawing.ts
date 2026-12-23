import type { ProviderId } from '@platform/shared/provider';

export type DrawingStyle = 'line' | 'solid' | 'duotone' | 'free';

export const STYLES: Record<DrawingStyle, { name: string; hint: string }> = {
  line: { name: 'Traço', hint: 'Só linhas, com a mesma espessura' },
  solid: { name: 'Preenchido', hint: 'Formas cheias, de uma cor' },
  duotone: { name: 'Duas cores', hint: 'Uma cor principal e outra de apoio' },
  free: { name: 'Ilustração', hint: 'Várias cores, com mais detalhes' },
};

export const GRIDS = [16, 20, 24, 32, 48, 64, 128, 512] as const;
export const MAX_VARIATIONS = 4;
export const MAX_COLORS = 5;

/** What the user asks for. */
export interface CreateRequest {
  description: string;
  style: DrawingStyle;
  grid: number;
  /** `#rrggbb`. Empty leaves it to the style: the colour of the text, or whatever the AI chooses. */
  colors: string[];
  variations: number;
  /** A picture for the AI to look at. */
  image: Reference | null;
  /** Another drawing, whose style is to be followed. */
  like: { id: string; name: string } | null;
}

export interface Reference {
  id: string;
  name: string;
}

export interface Ai {
  provider: ProviderId;
  model: string | null;
  effort: string | null;
}

export interface DrawingSummary {
  id: string;
  name: string;
  svg: string;
  /** In the library. The variations nobody opened are not. */
  kept: boolean;
  updatedAt: number;
}

export interface Creation {
  id: string;
  request: CreateRequest;
  createdAt: number;
  drawings: DrawingSummary[];
}

/** The drawing as it was after each change, for undo. */
export interface Step {
  svg: string;
  /** What was done, such as "Cor" or the words of the user. */
  label: string;
}

export interface Drawing {
  id: string;
  name: string;
  /** What was asked for, when an AI made it. */
  prompt: string | null;
  steps: Step[];
  /** The step on the screen. The ones after it can be done again. */
  at: number;
  /** The text in the editor when it is not the same as the step: it has an error, or things that are left out. */
  code: string | null;
}

export type DrawingContent = Pick<Drawing, 'name' | 'steps' | 'at' | 'code'>;

export const MAX_STEPS = 60;
/** Of all the steps together. */
export const MAX_STEPS_LENGTH = 3_000_000;
export const MAX_NAME = 80;

/** Adds a step after the current one. `merge` changes the current one, for what is still being dragged or typed. */
export function addStep({ steps, at }: Pick<Drawing, 'steps' | 'at'>, step: Step, merge = false): Pick<Drawing, 'steps' | 'at'> {
  if (steps[at]?.svg === step.svg) return { steps, at };
  // The first one is how it came, and can always be gone back to.
  const kept = steps.slice(0, merge && at > 0 ? at : at + 1);
  const next = [...kept, step];
  let length = next.reduce((sum, { svg }) => sum + svg.length, 0);
  while (next.length > 2 && (next.length > MAX_STEPS || length > MAX_STEPS_LENGTH)) length -= next.splice(1, 1)[0]!.svg.length;
  return { steps: next, at: next.length - 1 };
}
