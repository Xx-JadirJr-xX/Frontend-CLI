import { attempt } from '@platform/renderer/notices';
import * as edit from '@tool/shared/edit';
import { accept } from '../state';
import { addToTimeline, change, redo, seek, setSoundtrack, undo, useEditor } from './store';

const { getState: get, setState: set } = useEditor;

export const togglePlay = (): void => {
  const { project, playing, time } = get();
  if (!project?.clips.length) return;
  // From the start again once it got to the end.
  if (!playing && time >= edit.durationOf(project) - 0.01) seek(0);
  set({ playing: !playing, cropping: null });
};

export const pickClips = (): void => attempt(window.app.pickMedia('video').then((result) => addToTimeline(accept(result))));
export const pickSound = (): void =>
  attempt(
    window.app.pickMedia('sound').then((result) => {
      const [file] = accept(result);
      if (file) setSoundtrack(file);
    }),
  );

export const split = (): void => change((project) => edit.splitAt(project, get().time));

export function trim(edge: 'start' | 'end'): void {
  const { project, time } = get();
  if (!project) return;
  const found = edit.clipAt(project, time);
  change((old) => edit.trimTo(old, time, edge));
  // What was before the playhead is gone, so what it shows is now the start of the clip.
  if (edge === 'start' && found && get().project !== project) seek(found.from);
}

export function newText(): void {
  const { project, time } = get();
  if (!project?.clips.length) return;
  const { project: next, id } = edit.addText(project, time);
  change(() => next);
  set({ selection: { kind: 'text', id } });
}

export function removeSelected(): void {
  const { selection } = get();
  if (!selection) return;
  change((project) => (selection.kind === 'clip' ? edit.removeClip(project, selection.id) : selection.kind === 'text' ? edit.removeText(project, selection.id) : { ...project, soundtrack: null }));
  set({ selection: null, cropping: null });
}

const onClip = (act: (id: string) => void) => () => {
  const { selection } = get();
  if (selection?.kind === 'clip') act(selection.id);
};
export const duplicate = onClip((id) => change((project) => edit.duplicateClip(project, id)));
export const rotate = (direction: 1 | -1) => onClip((id) => change((project) => edit.rotateClip(project, id, direction)));
export const toggleMute = onClip((id) => change((project) => edit.updateClip(project, id, { muted: !project.clips.find((clip) => clip.id === id)?.muted })));
export const move = (by: number) => onClip((id) => change((project) => edit.moveClip(project, id, Math.max(0, project.clips.findIndex((clip) => clip.id === id) + by))));
export const toggleCrop = onClip((id) => {
  const { project, cropping, time } = get();
  const place = project && edit.placeClips(project).find(({ clip }) => clip.id === id);
  if (!place) return;
  set({ playing: false, cropping: cropping === id ? null : id });
  // It has to be on the screen.
  if (time < place.from || time >= place.to) seek(place.from);
});

const step = (seconds: number) => () => {
  set({ playing: false });
  seek(get().time + seconds);
};
const frame = (count: number) => () => step(count / (get().project?.fps ?? 30))();

interface Shortcut {
  /** As shown to the user. */
  keys: string;
  title: string;
  run: () => void;
  /** Not in the palette: moving around is only useful with the keys. */
  hidden?: boolean;
}

/** Keys that work while the editor is open and nothing is being typed. */
export const SHORTCUTS: Shortcut[] = [
  { keys: 'Espaço', title: 'Tocar ou pausar', run: togglePlay },
  { keys: 'S', title: 'Dividir no cursor', run: split },
  { keys: '[', title: 'Começar o trecho no cursor', run: () => trim('start') },
  { keys: ']', title: 'Terminar o trecho no cursor', run: () => trim('end') },
  { keys: 'Escape', title: 'Não selecionar nada', run: () => set({ selection: null, cropping: null }), hidden: true },
  { keys: 'Delete', title: 'Apagar o que está selecionado', run: removeSelected },
  { keys: 'Backspace', title: 'Apagar', run: removeSelected, hidden: true },
  { keys: 'D', title: 'Duplicar o trecho', run: duplicate },
  { keys: 'R', title: 'Girar para a direita', run: rotate(1) },
  { keys: 'Shift+R', title: 'Girar para a esquerda', run: rotate(-1) },
  { keys: 'C', title: 'Recortar a imagem', run: toggleCrop },
  { keys: 'M', title: 'Silenciar o trecho', run: toggleMute },
  { keys: 'T', title: 'Adicionar um texto', run: newText },
  { keys: 'Alt+ArrowLeft', title: 'Levar o trecho para antes', run: move(-1) },
  { keys: 'Alt+ArrowRight', title: 'Levar o trecho para depois', run: move(1) },
  { keys: 'Ctrl+Z', title: 'Desfazer', run: undo },
  { keys: 'Ctrl+Y', title: 'Refazer', run: redo },
  { keys: 'Ctrl+Shift+Z', title: 'Refazer', run: redo, hidden: true },
  { keys: 'ArrowLeft', title: 'Um quadro para trás', run: frame(-1), hidden: true },
  { keys: 'ArrowRight', title: 'Um quadro para a frente', run: frame(1), hidden: true },
  { keys: 'Shift+ArrowLeft', title: 'Um segundo para trás', run: step(-1), hidden: true },
  { keys: 'Shift+ArrowRight', title: 'Um segundo para a frente', run: step(1), hidden: true },
  { keys: 'Home', title: 'Ir para o começo', run: () => seek(0), hidden: true },
  { keys: 'End', title: 'Ir para o fim', run: () => seek(Infinity), hidden: true },
];
