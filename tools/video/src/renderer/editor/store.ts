import { create } from 'zustand';
import { tell } from '@platform/renderer/notices';
import { errorText } from '@platform/renderer/ui/format';
import { reportUnsaved } from '@platform/renderer/unsaved';
import { addClips, clamp, durationOf, emptyProject, mediaOf } from '@tool/shared/edit';
import type { Media, PreviewEvent, Strip } from '@tool/shared/media';
import type { OpenProject, Project } from '@tool/shared/project';

export type Selection = { kind: 'clip' | 'text'; id: string } | { kind: 'sound' } | null;

/** What the preview knows about a file. */
export interface Preview {
  /** null while the light copy is made. */
  url: string | null;
  /** From 0 to 1, of the light copy. */
  progress: number;
  error: string | null;
  strip: Strip | null;
}

interface State {
  project: Project | null;
  media: Record<string, Media>;
  missing: string[];
  previews: Record<string, Preview>;
  past: Project[];
  future: Project[];
  selection: Selection;
  /** Seconds of the finished video. */
  time: number;
  playing: boolean;
  /** The clip whose crop is being chosen. */
  cropping: string | null;
  saving: 'saved' | 'pending' | 'failed';
}

const CLOSED: State = { project: null, media: {}, missing: [], previews: {}, past: [], future: [], selection: null, time: 0, playing: false, cropping: null, saving: 'saved' };
/** Steps that can be undone. */
const HISTORY = 200;
/** Changes of the same thing this close together are one step, such as while a slider moves. */
const TOGETHER = 700;
const SAVE_AFTER = 400;
const TRY_AGAIN = 5_000;

export const useEditor = create<State>()(() => CLOSED);
const { getState: get, setState: set } = useEditor;

let lastChange = { what: '', at: 0 };
/** How many times in a row the project could not be written. */
let failures = 0;
let timer: ReturnType<typeof setTimeout> | undefined;

function later(wait: number): void {
  clearTimeout(timer);
  timer = setTimeout(() => void flush(), wait);
}

/**
 * Writes what is not written yet. Resolves to whether everything is safe. What was not written stays
 * here and is tried again. `asked` when the user waits for it, and has to know at once if it fails.
 */
export async function flush(asked = false): Promise<boolean> {
  clearTimeout(timer);
  const { project, saving } = get();
  if (!project || saving === 'saved') return true;
  try {
    await window.app.saveProject(project);
  } catch (error) {
    failures += 1;
    // Another program may have had the file only for a moment. Twice in a row, it is not that.
    if (asked || failures > 1) {
      if (asked || get().saving !== 'failed') tell(`O projeto não foi salvo: ${errorText(error)} O que você fez continua aqui, e vou continuar tentando.`, 'error');
      set({ saving: 'failed' });
    }
    later(TRY_AGAIN);
    return false;
  }
  failures = 0;
  if (get().saving === 'failed') tell('O projeto foi salvo.');
  // Something else may have changed in the meantime.
  if (get().project === project) {
    set({ saving: 'saved' });
    reportUnsaved('video', 0);
  } else set({ saving: 'pending' });
  return true;
}

function put(project: Project, rest: Partial<State>): void {
  set((state) => ({ project, time: clamp(state.time, 0, durationOf(project)), saving: state.saving === 'failed' ? 'failed' : 'pending', ...rest }));
  reportUnsaved('video', 1);
  later(SAVE_AFTER);
}

/** Changes the project in a way that can be undone. `what` names something that changes little by little. */
export function change(edit: (project: Project) => Project, what = ''): void {
  const { project, past } = get();
  if (!project) return;
  const next = edit(project);
  if (next === project) return;
  const now = Date.now();
  const same = what !== '' && what === lastChange.what && now - lastChange.at < TOGETHER;
  lastChange = { what, at: now };
  put(next, { future: [], past: same ? past : [...past, project].slice(-HISTORY) });
}

function travel(from: 'past' | 'future', to: 'past' | 'future'): void {
  const { project, [from]: source, [to]: target } = get();
  const next = source.at(-1);
  if (!project || !next) return;
  lastChange = { what: '', at: 0 };
  const { selection } = get();
  const stays = selection && (selection.kind === 'sound' ? next.soundtrack : selection.kind === 'clip' ? next.clips.some(({ id }) => id === selection.id) : next.texts.some(({ id }) => id === selection.id));
  put(next, { [from]: source.slice(0, -1), [to]: [...target, project], cropping: null, ...(!stays && { selection: null }) });
}
export const undo = (): void => travel('past', 'future');
export const redo = (): void => travel('future', 'past');

const patchPreview = (id: string, changes: Partial<Preview>) => set(({ previews }) => ({ previews: { ...previews, [id]: { ...(previews[id] ?? { url: null, progress: 0, error: null, strip: null }), ...changes } } }));

/** Finds how to play a file. `failed` when the last address did not play. */
export function preparePreview(id: string, failed = false): void {
  patchPreview(id, { url: null, progress: 0, error: null });
  window.app.preparePreview(id, failed).then(
    (url) => patchPreview(id, { url }),
    (error: unknown) => patchPreview(id, { error: errorText(error) }),
  );
}

/** Makes files known to the editor. They still have to go somewhere in the project. */
function learn(files: Media[]): void {
  set(({ media }) => ({ media: { ...media, ...Object.fromEntries(files.map((file) => [file.id, file])) } }));
  for (const { id, video } of files) {
    if (get().previews[id]?.url) continue;
    preparePreview(id);
    // Only decoration, so nothing is said when it fails.
    if (video) window.app.strip(id).then((strip) => patchPreview(id, { strip }), console.warn);
  }
}

export function addToTimeline(files: Media[], index?: number): void {
  const videos = files.filter(({ video }) => video);
  if (!videos.length) {
    if (files.length) tell('Só vídeos entram na linha do tempo. Use "Trilha" para um arquivo de som.', 'error');
    return;
  }
  learn(videos);
  change((project) => addClips(project, videos, index));
}

export function setSoundtrack(file: Media): void {
  if (!file.audio) return tell(`${file.name} não tem som.`, 'error');
  learn([file]);
  change((project) => ({ ...project, soundtrack: { volume: 1, replace: false, fade: true, ...project.soundtrack, offset: 0, media: file.id } }));
  set({ selection: { kind: 'sound' } });
}

const day = new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

/** Starts another project, with the files if there are any. Nothing is written until there is something in it. */
export function newProject(files: Media[] = []): void {
  void closeProject().then((closed) => {
    if (!closed) return;
    const [first] = files;
    set({ ...CLOSED, project: emptyProject(first ? first.name.replace(/\.[^.]+$/, '').slice(0, 100) || 'Vídeo' : `Vídeo de ${day.format(new Date())}`) });
    if (files.length) addToTimeline(files);
    set({ past: [] });
  });
}

function know({ media, missing }: OpenProject): void {
  set({ missing });
  // The others would fail, and there is a question about them on the screen.
  learn(media.filter(({ id }) => !missing.includes(id)));
  set((state) => ({ media: { ...state.media, ...Object.fromEntries(media.map((file) => [file.id, file])) } }));
}

export async function openProject(id: string): Promise<void> {
  if (!(await closeProject())) return;
  const opened = await window.app.openProject(id);
  // Another one was started while this one was read.
  if (!(await closeProject())) return;
  set({ ...CLOSED, project: opened.project });
  know(opened);
}

export async function findMissing(id: string): Promise<void> {
  const { project } = get();
  if (!project || !(await flush(true))) return;
  const found = await window.app.findMedia(project.id, id);
  if (!found || get().project?.id !== project.id) return;
  // Only where the files are. The cuts on the screen can be newer than the ones that were written.
  know(found);
}

/** false when what was done could not be written, and so the project stays open. */
export async function closeProject(): Promise<boolean> {
  if (!get().project) return true;
  set({ playing: false });
  // Again if something changed while it was being written.
  while (get().saving !== 'saved') if (!(await flush(true))) return false;
  void window.app.releasePreviews().catch(console.warn);
  set(CLOSED);
  return true;
}

/** Whether everything the project needs is where it should be. */
export const isComplete = ({ project, missing }: Pick<State, 'project' | 'missing'>): boolean => !project || !mediaOf(project).some((id) => missing.includes(id));

export const seek = (time: number): void => set(({ project }) => ({ time: clamp(time, 0, project ? durationOf(project) : 0) }));

export function startEditor(): void {
  window.app.onEvent<PreviewEvent>((event) => {
    if (event.type === 'video:preview' && get().previews[event.id]) patchPreview(event.id, { progress: event.progress });
  });
}
