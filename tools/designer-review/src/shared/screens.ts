import type { Board, Locator, Screen, Step } from './model';
import { withRisk } from './risk';
import { labelOf } from './steps';

export const newId = () => crypto.randomUUID().slice(0, 8);

/** What a window can be. A picture may be smaller or larger than that, and only this much of it is compared. */
export const MAX_SIDE = 20_000;
export const sideOf = (value: number) => Math.min(MAX_SIDE, Math.max(1, Math.round(value)));

/** How tall the window is for a board. A page longer than a window scrolls. */
export const windowHeight = ({ width, height, scrolls }: Pick<Board, 'width' | 'height' | 'scrolls'>) => sideOf(scrolls ? Math.min(height, width < 600 ? 844 : width < 1000 ? 1024 : 900) : height);

export const screenFor = (board: Board, url: string): Screen => ({
  id: newId(),
  title: (board.title.trim() || board.id).slice(0, 200),
  boardId: board.id,
  width: sideOf(board.width),
  height: windowHeight(board),
  referenceSteps: [],
  url,
  steps: [],
  ignored: [],
});

/** Nothing is lost when it goes away. */
export const isUntouched = ({ steps, referenceSteps, ignored }: Screen) => steps.length + referenceSteps.length + ignored.length === 0;

/** What can be done to an element to see how it looks then. */
export const ACTIONS = { hover: 'Mouse em cima', focus: 'Com o foco', click: 'Depois do clique' } as const;

/** Another screen, the same as this one but with something done on both sides. */
export function stateOf(screen: Screen, action: keyof typeof ACTIONS, on: Locator, isSite: boolean): Screen {
  // Nothing in a prototype is for real, unless it is a site.
  const here: Step = isSite ? withRisk({ do: action, on }, newId()) : { do: action, on, id: newId(), risky: false };
  // In the application the same thing is found by its role and name. Its place is another.
  const there = withRisk({ do: action, on: { ...on, path: '' } }, newId());
  return { ...screen, id: newId(), title: `${screen.title}: ${ACTIONS[action].toLowerCase()} em ${labelOf(on)}`.slice(0, 200), referenceSteps: [...screen.referenceSteps, here], steps: [...screen.steps, there] };
}
