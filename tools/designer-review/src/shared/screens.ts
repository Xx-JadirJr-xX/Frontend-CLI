import type { Board, Screen } from './model';

export const newId = () => crypto.randomUUID().slice(0, 8);

/** How tall the window is for a board. A page longer than a window scrolls. */
export const windowHeight = ({ width, height, scrolls }: Pick<Board, 'width' | 'height' | 'scrolls'>) => (scrolls ? Math.min(height, width < 600 ? 844 : width < 1000 ? 1024 : 900) : height);

export const screenFor = (board: Board, url: string): Screen => ({
  id: newId(),
  title: (board.title.trim() || board.id).slice(0, 200),
  boardId: board.id,
  width: board.width,
  height: windowHeight(board),
  referenceSteps: [],
  url,
  steps: [],
  ignored: [],
});

/** Nothing is lost when it goes away. */
export const isUntouched = ({ steps, referenceSteps, ignored }: Screen) => steps.length + referenceSteps.length + ignored.length === 0;
