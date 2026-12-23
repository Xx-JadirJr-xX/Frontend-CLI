import { create } from 'zustand';
import { attempt, tell } from '@platform/renderer/notices';
import { errorText } from '@platform/renderer/ui/format';
import { DEFAULT_OPTIONS, DEFAULT_OUTPUT, OUTPUT_FORMATS, type ConvertOptions, type OutputOptions } from '@tool/shared/convert';
import type { Added, BatchResult, ImageEvent, Picture, PictureInfo } from '@tool/shared/ipc';

export type Status = { state: 'waiting' } | { state: 'working' } | { state: 'done'; name: string; size: number; width: number; height: number } | { state: 'failed'; message: string };

export interface Row extends Picture {
  /** null until it is read. */
  info: PictureInfo | null;
  /** Why it cannot be read. */
  problem: string | null;
  status: Status;
}

interface State {
  rows: Row[];
  selected: string | null;
  options: ConvertOptions;
  output: OutputOptions;
  /** The name of the folder. */
  destination: string | null;
  running: boolean;
  last: BatchResult | null;
}

const STORED = 'image.convert';
const WAITING: Status = { state: 'waiting' };

/** The choices of the last time. What is no longer known gives way to the usual ones. */
function storedChoices(): Pick<State, 'options' | 'output'> {
  try {
    const { options, output } = JSON.parse(localStorage.getItem(STORED) ?? '{}') as Partial<Pick<State, 'options' | 'output'>>;
    if (!options || !output || !OUTPUT_FORMATS.includes(options.format)) throw new Error();
    return { options: { ...DEFAULT_OPTIONS, ...options }, output: { ...DEFAULT_OUTPUT, ...output } };
  } catch {
    return { options: DEFAULT_OPTIONS, output: DEFAULT_OUTPUT };
  }
}

export const useConverter = create<State>()(() => ({ rows: [], selected: null, ...storedChoices(), destination: null, running: false, last: null }));
const { setState: set, getState: get } = useConverter;

const changeRow = (id: string, changes: Partial<Row>) => set(({ rows }) => ({ rows: rows.map((row) => (row.id === id ? { ...row, ...changes } : row)) }));

export function changeChoices({ options, output }: { options?: Partial<ConvertOptions>; output?: Partial<OutputOptions> }): void {
  set((state) => {
    const next = { options: { ...state.options, ...options }, output: { ...state.output, ...output } };
    localStorage.setItem(STORED, JSON.stringify(next));
    // What was converted no longer is what the choices say.
    return { ...next, last: null, rows: state.rows.map((row) => (row.status.state === 'waiting' ? row : { ...row, status: WAITING })) };
  });
}

export function addRows(added: Added | null): void {
  if (!added) return;
  const known = new Set(get().rows.map(({ id }) => id));
  const rows = added.pictures.filter(({ id }) => !known.has(id)).map((picture): Row => ({ ...picture, info: null, problem: null, status: WAITING }));
  set((state) => ({ rows: [...state.rows, ...rows], selected: state.selected ?? rows[0]?.id ?? null, last: null }));
  if (added.full) tell('A lista aceita até 5.000 imagens. As que passaram disso ficaram de fora.', 'error');
  else if (added.missing.length) tell(`Não existe mais: ${added.missing.slice(0, 3).join(', ')}${added.missing.length > 3 ? ` e outras ${added.missing.length - 3}` : ''}.`, 'error');
  else if (!rows.length) tell(added.pictures.length ? 'Essas imagens já estão na lista.' : 'Nenhuma imagem foi encontrada ali.');
}

const asked = new Set<string>();

/** Reads the size and the thumbnail of a picture, once, when its row comes into view. */
export function readInfo(id: string): void {
  if (asked.has(id)) return;
  asked.add(id);
  window.app.describePicture(id).then(
    (info) => changeRow(id, { info }),
    (error: unknown) => changeRow(id, { problem: errorText(error) }),
  );
}

export function removeRows(ids: string[]): void {
  const gone = new Set(ids);
  set(({ rows, selected }) => {
    const left = rows.filter(({ id }) => !gone.has(id));
    return { rows: left, last: null, selected: selected && gone.has(selected) ? (left[0]?.id ?? null) : selected };
  });
  attempt(window.app.forgetPictures(ids));
}

export async function pickDestination(): Promise<string | null> {
  const destination = await window.app.pickDestination();
  if (destination) set({ destination });
  return destination;
}

export async function convertAll(): Promise<void> {
  const { rows, options, output, running } = get();
  if (running || !rows.length) return;
  if (output.place === 'folder' && !get().destination && !(await pickDestination())) return;
  set({ running: true, last: null, rows: get().rows.map((row) => ({ ...row, status: WAITING })) });
  try {
    const last = await window.app.convertPictures(get().rows.map(({ id }) => id), options, output);
    // Those that were in the middle of it when the user gave up.
    set((state) => ({ last, rows: state.rows.map((row) => (row.status.state === 'working' ? { ...row, status: WAITING } : row)) }));
  } finally {
    set({ running: false });
  }
}

export const cancel = () => attempt(window.app.cancelConversion());

/** Follows what the main process says about each file. */
export function followConversion(): () => void {
  return window.app.onEvent<ImageEvent>((event) => {
    if (event.type !== 'image:progress') return;
    // Late news of a conversion that was cancelled.
    if (!get().running) return;
    const { id } = event;
    if (event.status === 'working') changeRow(id, { status: { state: 'working' } });
    else if (event.status === 'failed') changeRow(id, { status: { state: 'failed', message: event.message } });
    else changeRow(id, { status: { state: 'done', name: event.name, size: event.size, width: event.width, height: event.height } });
  });
}
