import { create } from 'zustand';
import { attempt, tell } from '@platform/renderer/notices';
import { reportUnsaved } from '@platform/renderer/unsaved';
import { isEdited, NO_ADJUST, NO_EDITS, sizeOf, withShape, type Edits, type Mark, type Rect, type Shape, type Size } from '@tool/shared/edits';
import type { InputFormat } from '@tool/shared/convert';
import type { OpenPicture } from '@tool/shared/ipc';
import { present, record, redo, startHistory, undo, type History } from './history';
import { Painter } from './painter';

export type Tool = 'select' | 'crop' | 'size' | 'adjust' | 'arrow' | 'box' | 'text' | 'number' | 'hide';

export interface Editing {
  work: string;
  name: string;
  format: InputFormat;
  hasDetails: boolean;
  original: Size;
  painter: Painter;
  history: History;
  /** The edits that are on the disk. */
  kept: Edits;
}

/** How the next marks are made. */
export interface Brush {
  color: string;
  /** In thousandths of the longest side, so it looks the same in a photo and in a small picture. */
  weight: number;
  hide: 'blur' | 'cover';
}

interface State {
  editing: Editing | null;
  opening: boolean;
  /** What is being dragged, before it becomes a step. */
  draft: Edits | null;
  tool: Tool;
  selected: string | null;
  /** The text with the cursor in it. */
  writing: string | null;
  crop: Rect | null;
  /** The proportion of the area to cut, `width / height`. */
  ratio: number | null;
  brush: Brush;
  /** `fit`, or how many points of the screen each one of the picture takes. */
  zoom: number | 'fit';
  /** From 0 to 100, where the original ends and the result begins. null when they are not compared. */
  comparing: number | null;
  /** The window that saves is open. */
  saving: boolean;
  /** The last changes could not be kept, and the user is asked whether to close anyway. */
  losing: boolean;
}

const CLOSED = { editing: null, draft: null, tool: 'select' as Tool, selected: null, writing: null, crop: null, ratio: null, zoom: 'fit' as const, comparing: null, saving: false, losing: false };

export const useEditor = create<State>()(() => ({ ...CLOSED, opening: false, brush: { color: '#e5322d', weight: 5, hide: 'blur' } }));
const { setState: set, getState: get } = useEditor;

/** The edits as they are seen now. */
export const editsOf = ({ editing, draft }: Pick<State, 'editing' | 'draft'>): Edits => draft ?? (editing ? present(editing.history) : NO_EDITS);
export const currentEdits = (): Edits => editsOf(get());
export const currentSize = (state: Pick<State, 'editing' | 'draft'> = get()): Size => (state.editing ? sizeOf(state.editing.original, editsOf(state).shapes) : { width: 1, height: 1 });

/** Shows a picture. `load` is any of the ways of opening one. */
export async function openWith(load: () => Promise<OpenPicture | null>): Promise<boolean> {
  if (get().opening) return false;
  set({ opening: true });
  try {
    const opened = await load();
    if (!opened) return false;
    // It is the one already here, and what is here may be newer than what was read from the disk.
    if (opened.work === get().editing?.work) return true;
    if (!(await flush())) throw new Error('As últimas mudanças da imagem aberta não puderam ser guardadas. Salve-a, ou feche-a, antes de abrir outra.');
    close();
    const { width, height, pixels, edits, ...rest } = opened;
    const picture = { width, height, data: new Uint8ClampedArray(pixels.buffer, pixels.byteOffset, pixels.byteLength) };
    set({ ...CLOSED, editing: { ...rest, original: { width, height }, painter: new Painter(picture), history: startHistory(edits ?? NO_EDITS), kept: edits ?? NO_EDITS } });
    if (edits && isEdited(edits)) tell('Continuando as edições guardadas desta imagem. Para começar de novo, use "Voltar à original".');
    return true;
  } finally {
    set({ opening: false });
  }
}

export function close(): void {
  get().editing?.painter.close();
  set(CLOSED);
  reportUnsaved('image', 0);
}

/** So the program asks before it closes with something that is not on the disk. */
function reportKept(): void {
  const { editing } = get();
  reportUnsaved('image', editing && present(editing.history) !== editing.kept ? 1 : 0);
}

/** Writes the edits down. The main process keeps the order. */
async function keep({ work, history }: Editing): Promise<void> {
  const edits = present(history);
  reportKept();
  try {
    await window.app.saveEdits(work, edits);
    const { editing } = get();
    if (editing?.work === work) set({ editing: { ...editing, kept: edits } });
  } finally {
    // When it failed, there is still something to lose. The next change tries again.
    reportKept();
  }
}

/** Tries again to keep what could not be. False when it still cannot. */
export async function flush(): Promise<boolean> {
  const { editing } = get();
  if (!editing || present(editing.history) === editing.kept) return true;
  return keep(editing).then(
    () => true,
    () => false,
  );
}

function setHistory(change: (history: History) => History): void {
  const { editing } = get();
  if (!editing) return;
  const history = change(editing.history);
  const next = history === editing.history ? editing : { ...editing, history };
  const { marks } = present(history);
  const still = (id: string | null) => (marks.some((mark) => mark.id === id) ? id : null);
  set((state) => ({ editing: next, draft: null, selected: still(state.selected), writing: still(state.writing) }));
  if (next !== editing) attempt(keep(next));
}

/** Shows edits that may still change, as a control moves. */
export const sketch = (draft: Edits | null): void => set({ draft });
/** Makes them a step that can be undone. Those of the same `group` are one step while nothing else happens. */
export const commit = (edits: Edits, group?: string): void => setHistory((history) => record(history, edits, group));
/** What was being dragged becomes a step. */
export const commitSketch = (group?: string): void => {
  const { draft } = get();
  if (draft) commit(draft, group);
};

export const undoStep = (): void => leaveCrop(() => setHistory(undo));
export const redoStep = (): void => leaveCrop(() => setHistory(redo));

/** The area to cut was drawn over the picture as it was. */
function leaveCrop(change: () => void): void {
  change();
  if (get().tool === 'crop') set({ crop: null });
}

export function changeShape(shape: Shape): void {
  const { editing } = get();
  if (!editing) return;
  commit(withShape(present(editing.history), shape, editing.original));
  set({ crop: null });
}

export const reset = (): void => {
  commit({ ...NO_EDITS, adjust: { ...NO_ADJUST } });
  set({ crop: null, selected: null, writing: null });
};

export function pickTool(tool: Tool): void {
  // Text left empty is not a mark.
  finishWriting();
  set({ tool, crop: null, ratio: null, selected: null });
}

export const changeMark = (edits: Edits, id: string, change: (mark: Mark) => Mark): Edits => ({ ...edits, marks: edits.marks.map((mark) => (mark.id === id ? change(mark) : mark)) });

export function removeMark(id: string): void {
  const edits = currentEdits();
  commit({ ...edits, marks: edits.marks.filter((mark) => mark.id !== id) });
}

export function finishWriting(): void {
  const { writing } = get();
  if (!writing) return;
  const mark = currentEdits().marks.find(({ id }) => id === writing);
  set({ writing: null });
  if (mark?.type === 'text' && !mark.text.trim()) removeMark(mark.id);
}
