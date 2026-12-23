import { ArrowLeft, Music, Pause, Play, Plus, Redo2, Scissors, Trash2, Type, Undo2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { attempt } from '@platform/renderer/notices';
import { matchesShortcut } from '@platform/renderer/shell/shortcuts';
import { durationOf, mediaOf } from '@tool/shared/edit';
import type { Project } from '@tool/shared/project';
import { DropArea } from '../DropArea';
import { formatMoment } from '../format';
import { accept } from '../state';
import { newText, pickClips, pickSound, removeSelected, SHORTCUTS, split, togglePlay } from './actions';
import { ExportDialog } from './ExportDialog';
import { Inspector } from './Inspector';
import { Stage } from './Stage';
import { addToTimeline, change, closeProject, findMissing, isComplete, redo, undo, useEditor } from './store';
import { Timeline } from './Timeline';

/** Keys of the editor, unless something is being typed or asked. */
function useShortcuts() {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target instanceof HTMLElement ? event.target : null;
      if (document.querySelector('dialog[open]')) return;
      const range = target instanceof HTMLInputElement && ['range', 'checkbox', 'radio', 'color'].includes(target.type);
      if (target?.closest('textarea, select, input') && !range) return;
      // The arrows move the slider that has the focus.
      if (range && event.key.startsWith('Arrow')) return;
      const shortcut = SHORTCUTS.find(({ keys }) => matchesShortcut(event, keys === 'Espaço' ? ' ' : keys));
      if (!shortcut) return;
      // Otherwise the space would also press the last button that was clicked.
      event.preventDefault();
      if (event.key === ' ') target?.blur();
      shortcut.run();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);
}

function Clock({ total }: { total: number }) {
  const time = useEditor((state) => state.time);
  return (
    <span className="clock">
      <output aria-label="Posição">{formatMoment(time)}</output> <span className="muted">/ {formatMoment(total)}</span>
    </span>
  );
}

function Missing({ project }: { project: Project }) {
  const missing = useEditor((state) => state.missing);
  const media = useEditor((state) => state.media);
  const lost = mediaOf(project).filter((id) => missing.includes(id));
  if (!lost.length) return null;
  return (
    <div className="missing" role="alert">
      <p>{lost.length === 1 ? 'Um arquivo deste projeto não está mais onde estava. Mostre onde ele está agora.' : `${lost.length} arquivos deste projeto não estão mais onde estavam. Mostre onde está um deles, e os outros da mesma pasta são achados junto.`}</p>
      <ul>
        {lost.map((id) => (
          <li key={id}>
            <span title={media[id]?.folder}>{media[id]?.name}</span>
            <button className="button" onClick={() => attempt(findMissing(id))}>
              Procurar
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

const SAVING = { saved: 'Salvo', pending: 'Salvando', failed: 'Não foi salvo' };

export function Editor({ project }: { project: Project }) {
  useShortcuts();
  const [exporting, setExporting] = useState(false);
  const playing = useEditor((state) => state.playing);
  const saving = useEditor((state) => state.saving);
  const canUndo = useEditor((state) => state.past.length > 0);
  const canRedo = useEditor((state) => state.future.length > 0);
  const selected = useEditor((state) => state.selection !== null);
  const complete = useEditor(isComplete);
  const empty = project.clips.length === 0;
  const total = durationOf(project);
  const [name, setName] = useState<string | null>(null);
  // Kept as it is typed, so that closing the window does not lose it. An empty one goes back to what it was.
  const rename = (text: string) => {
    setName(text);
    const next = text.trim();
    if (next) change((old) => (old.name === next ? old : { ...old, name: next }), 'name');
  };
  return (
    <DropArea className="editor" onAdd={(result) => addToTimeline(accept(result))}>
      <header className="editor-bar">
        <button className="icon-button" aria-label="Voltar para os projetos" title="Projetos" onClick={() => void closeProject()}>
          <ArrowLeft size={17} />
        </button>
        <input className="project-name" aria-label="Nome do projeto" maxLength={120} value={name ?? project.name} onChange={(event) => rename(event.target.value)} onBlur={() => setName(null)} onKeyDown={(event) => event.key === 'Enter' && event.currentTarget.blur()} />
        <span className={saving === 'failed' ? 'error' : 'muted'} role="status">
          {SAVING[saving]}
        </span>
        <button className="button" data-kind="primary" disabled={empty || !complete} onClick={() => setExporting(true)}>
          Exportar
        </button>
      </header>
      <div className="editor-middle">
        <div className="viewer">
          <Missing project={project} />
          <Stage project={project} />
          <div className="transport">
            <button className="icon-button" aria-label={playing ? 'Pausar a prévia' : 'Tocar a prévia'} title="Espaço" disabled={empty} onClick={togglePlay}>
              {playing ? <Pause size={18} /> : <Play size={18} />}
            </button>
            <Clock total={total} />
          </div>
        </div>
        <Inspector project={project} />
      </div>
      <Timeline project={project}>
        <button className="button" onClick={pickClips}>
          <Plus size={15} aria-hidden /> Vídeo
        </button>
        <button className="button" disabled={empty} onClick={newText} title="T">
          <Type size={15} aria-hidden /> Texto
        </button>
        <button className="button" disabled={empty || project.soundtrack !== null} onClick={pickSound}>
          <Music size={15} aria-hidden /> Trilha
        </button>
        <span className="separator" />
        <button className="button" disabled={empty} onClick={split} title="S">
          <Scissors size={15} aria-hidden /> Dividir
        </button>
        <button className="icon-button" disabled={!selected} aria-label="Apagar o selecionado" title="Delete" onClick={removeSelected}>
          <Trash2 size={16} />
        </button>
        <button className="icon-button" disabled={!canUndo} aria-label="Desfazer" title="Ctrl+Z" onClick={undo}>
          <Undo2 size={16} />
        </button>
        <button className="icon-button" disabled={!canRedo} aria-label="Refazer" title="Ctrl+Y" onClick={redo}>
          <Redo2 size={16} />
        </button>
      </Timeline>
      {exporting && <ExportDialog project={project} onClose={() => setExporting(false)} />}
    </DropArea>
  );
}
