import { create } from 'zustand';
import { tell } from '@platform/renderer/notices';
import { errorText } from '@platform/renderer/ui/format';
import { reportUnsaved } from '@platform/renderer/unsaved';
import { addStep, MAX_NAME, type Ai, type CreateRequest, type Creation, type Drawing, type DrawingSummary, type Reference } from '@tool/shared/drawing';
import type { SvgIconsEvent } from '@tool/shared/ipc';
import { describeRemoved, type SvgElement } from '@tool/shared/svg/read';
import { toDrawing, writeSvg } from '@tool/shared/svg/write';
import { MAX_LENGTH, SvgError } from '@tool/shared/svg/xml';
import { changeRequest, setWish } from './draft';

export type Screen = { name: 'create' } | { name: 'library' } | { name: 'environment' } | { name: 'drawing'; id: string };
export type EditorTab = 'adjust' | 'code' | 'export';

export interface OpenDrawing extends Drawing {
  /** While an AI is changing it. */
  job: string | null;
}

interface State {
  screen: Screen;
  /** Where the arrow of the drawing leads back to. */
  from: 'create' | 'library';
  tab: EditorTab;
  creations: Creation[];
  /** With those that are not on the screen. */
  creationsTotal: number;
  /** The one being made, with what is already here. */
  working: { job: string; request: CreateRequest; drawings: DrawingSummary[] } | null;
  createError: string | null;
  image: (Reference & { preview: string | null }) | null;
  open: Record<string, OpenDrawing>;
  /** Grows when something in the library changes. */
  libraryVersion: number;
}

export const useApp = create<State>()(() => ({
  screen: { name: 'create' },
  from: 'create',
  tab: 'adjust',
  creations: [],
  creationsTotal: 0,
  working: null,
  createError: null,
  image: null,
  open: {},
  libraryVersion: 0,
}));

const get = useApp.getState;
const set = useApp.setState;

export async function start(): Promise<void> {
  window.app.onEvent((event) => {
    const { type, job, drawing } = event as unknown as SvgIconsEvent;
    if (type !== 'variation') return;
    set(({ working }) => (working?.job === job ? { working: { ...working, drawings: [...working.drawings, drawing] } } : {}));
  });
  await reloadCreations();
}

export const go = (screen: Screen) => set(({ from }) => ({ screen, from: screen.name === 'create' || screen.name === 'library' ? screen.name : from }));
const libraryChanged = () => set(({ libraryVersion }) => ({ libraryVersion: libraryVersion + 1 }));
const PAGE = 30;
let creationsShown = PAGE;
async function reloadCreations(): Promise<void> {
  const { creations, total } = await window.app.listCreations(creationsShown);
  set({ creations, creationsTotal: total });
}
export async function moreCreations(): Promise<void> {
  creationsShown = Math.min(1000, creationsShown + PAGE);
  await reloadCreations();
}

/* Creating */

export async function createDrawings(request: CreateRequest, ai: Ai): Promise<void> {
  if (get().working) return;
  const job = crypto.randomUUID();
  set({ working: { job, request, drawings: [] }, createError: null });
  try {
    const { drawings } = await window.app.createDrawings(job, request, ai);
    if (drawings.length < request.variations) set({ createError: `Só ${drawings.length} de ${request.variations} variações ficaram prontas.` });
  } catch (error) {
    set({ createError: errorText(error) });
  }
  await reloadCreations().catch(() => {});
  set({ working: null });
}

export const cancelCreation = () => {
  const { working } = get();
  if (working) void window.app.cancelJob(working.job);
};

export async function removeCreation(id: string): Promise<void> {
  await window.app.removeCreation(id);
  await reloadCreations();
}

/* Drawings */

function show(drawing: Drawing): void {
  set(({ open }) => ({ open: { ...open, [drawing.id]: { ...drawing, job: open[drawing.id]?.job ?? null } } }));
  go({ name: 'drawing', id: drawing.id });
}

export async function openDrawing(id: string): Promise<void> {
  // What is here is newer than what is saved.
  if (get().open[id]) return go({ name: 'drawing', id });
  show(await window.app.openDrawing(id));
  libraryChanged();
  await reloadCreations();
}

export async function duplicateDrawing(id: string): Promise<void> {
  await flush(id);
  show(await window.app.duplicateDrawing(id));
  libraryChanged();
}

export async function removeDrawing(id: string): Promise<void> {
  const { open, screen, from } = get();
  if (open[id]?.job) void window.app.cancelJob(open[id].job);
  clearTimeout(pending.get(id)?.timer);
  pending.delete(id);
  await window.app.removeDrawing(id);
  countUnsaved();
  setWish(id, '');
  if (screen.name === 'drawing' && screen.id === id) go({ name: from });
  set(({ open: { [id]: _, ...rest } }) => ({ open: rest }));
  libraryChanged();
  await reloadCreations();
}

/** Those with something that is not saved yet, and when it will be. */
const pending = new Map<string, { timer: ReturnType<typeof setTimeout> | undefined; revision: number }>();
const countUnsaved = () => reportUnsaved('drawings', pending.size);
let revisions = 0;

async function flush(id: string): Promise<void> {
  const waiting = pending.get(id);
  const drawing = get().open[id];
  if (!waiting || !drawing) return;
  clearTimeout(waiting.timer);
  const { name, steps, at, code } = drawing;
  await window.app.saveDrawing(id, { name: name.trim() || 'Sem nome', steps, at, code });
  // It may have changed again in the meantime, and then it is still not saved.
  if (pending.get(id)?.revision === waiting.revision) pending.delete(id);
  countUnsaved();
  libraryChanged();
}

/** `isLasting` is for what is still going on, as when typing: it is saved when it rests. The rest is saved at once. */
function change(id: string, changes: Partial<OpenDrawing>, isLasting = false): void {
  const drawing = get().open[id];
  if (!drawing) return;
  set(({ open }) => ({ open: { ...open, [id]: { ...drawing, ...changes } } }));
  clearTimeout(pending.get(id)?.timer);
  const save = () => {
    flush(id).catch((error: unknown) => tell(`O desenho não foi salvo. ${errorText(error)}`, 'error'));
  };
  pending.set(id, { timer: isLasting ? setTimeout(save, 400) : undefined, revision: (revisions += 1) });
  countUnsaved();
  if (!isLasting) save();
}

export const rename = (id: string, name: string) => change(id, { name: name.slice(0, MAX_NAME) }, true);

/** What is still being dragged or typed is one step, and not one for each move. */
let lasting: { id: string; key: string; until: number } | null = null;

/** `key` names what is being changed. Changes of the same thing one after the other become one step. */
export function applyStep(id: string, svg: string, label: string, key?: string, code: string | null = null): void {
  const drawing = get().open[id];
  if (!drawing) return;
  if (svg.length > MAX_LENGTH) return tell('Com essa mudança o desenho passaria de 1 MB, o limite daqui.', 'error');
  const now = Date.now();
  const merge = key !== undefined && lasting?.id === id && lasting.key === key && now < lasting.until;
  lasting = key === undefined ? null : { id, key, until: now + 1500 };
  change(id, { ...addStep(drawing, { svg, label }, merge), code }, key !== undefined);
}

export function applyTree(id: string, root: SvgElement, label: string, key?: string): void {
  applyStep(id, writeSvg(root), label, key);
}

/** What was typed in the editor. The drawing only follows it when it can be read. */
export function typeCode(id: string, text: string): void {
  let svg: string;
  try {
    svg = toDrawing(text).svg;
  } catch {
    lasting = null;
    return change(id, { code: text }, true);
  }
  applyStep(id, svg, 'Código', 'code', text === svg ? null : text);
}

/** Why a text is not a drawing, or null when it is one. */
export function problemOf(text: string | null): SvgError | null {
  if (text === null) return null;
  try {
    toDrawing(text);
    return null;
  } catch (error) {
    if (error instanceof SvgError) return error;
    throw error;
  }
}

/** Puts the drawing back in the editor, in place of what is there. */
export const dropCode = (id: string) => change(id, { code: null });

export function move(id: string, by: -1 | 1): void {
  const drawing = get().open[id];
  if (!drawing || drawing.job || !drawing.steps[drawing.at + by]) return;
  // What was written and has an error is in no step, so it would be lost.
  if (problemOf(drawing.code)) return tell('O código tem um erro. Corrija ou descarte o que foi escrito antes de desfazer ou refazer.');
  lasting = null;
  change(id, { at: drawing.at + by, code: null });
}

export async function adjust(id: string, wish: string, ai: Ai): Promise<void> {
  const drawing = get().open[id];
  if (!drawing || drawing.job) return;
  const job = crypto.randomUUID();
  const setJob = (value: string | null) => set(({ open }) => (open[id] ? { open: { ...open, [id]: { ...open[id], job: value } } } : {}));
  setJob(job);
  try {
    const svg = await window.app.adjustDrawing(job, drawing.steps[drawing.at]!.svg, wish, ai);
    setJob(null);
    if (svg === drawing.steps[drawing.at]!.svg) return tell('A IA devolveu o desenho sem nenhuma mudança. Tente pedir de outro jeito.');
    applyStep(id, svg, wish);
    setWish(id, '');
  } finally {
    setJob(null);
  }
}

/** Draws another one that looks like it belongs with this. */
export function createLike({ id, name }: { id: string; name: string }): void {
  changeRequest({ like: { id, name } });
  go({ name: 'create' });
}

/* What comes from outside */

const MAX_FILE = 50_000_000;
const isSvgFile = (file: File) => /\.svgz?$/i.test(file.name) || file.type === 'image/svg+xml';

/** Drawings go to the library, and a picture becomes the reference for a new one. */
export async function bringFiles(files: File[]): Promise<void> {
  const problems: string[] = [];
  const opened: Drawing[] = [];
  for (const file of files) {
    try {
      if (file.size > MAX_FILE) throw new Error('É grande demais.');
      const data = new Uint8Array(await file.arrayBuffer());
      if (isSvgFile(file)) {
        const { drawing, removed } = await window.app.importDrawing(file.name.slice(-200), data);
        opened.push(drawing);
        const text = describeRemoved(removed);
        if (text) problems.push(`${drawing.name}: o desenho foi importado sem ${text}.`);
      } else {
        const image = await window.app.addReference(file.name.slice(-200) || 'Imagem colada', data);
        set({ image, screen: { name: 'create' }, from: 'create' });
      }
    } catch (error) {
      problems.push(`${file.name || 'Imagem colada'}: ${errorText(error)}`);
    }
  }
  if (opened.length) {
    libraryChanged();
    if (opened.length === 1) show(opened[0]!);
    else go({ name: 'library' });
  }
  if (problems.length) tell(problems.join('\n'), opened.length ? 'info' : 'error');
}

export const bringCode = (text: string) => bringFiles([new File([text], 'Desenho colado.svg')]);
