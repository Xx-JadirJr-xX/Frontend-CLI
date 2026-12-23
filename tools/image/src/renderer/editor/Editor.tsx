import { ArrowUpRight, Columns2, Copy, Crop, EyeOff, Hash, Maximize, MousePointer2, Redo2, Save, Scaling, SlidersHorizontal, Square, Type, Undo2, X, ZoomIn, ZoomOut, type LucideIcon } from 'lucide-react';
import { useCallback, useRef } from 'react';
import { attempt, tell } from '@platform/renderer/notices';
import { ConfirmDialog } from '@platform/renderer/ui/ConfirmDialog';
import { isEdited } from '@tool/shared/edits';
import { canRedo, canUndo } from './history';
import { Home } from './Home';
import { Panel } from './Panel';
import { SaveDialog } from './SaveDialog';
import { Stage, useFit } from './Stage';
import { close, currentSize, editsOf, finishWriting, pickTool, redoStep, reset, undoStep, useEditor, type Editing, type Tool } from './store';
import { TOOL_KEYS, useEditorKeys } from './useEditorKeys';
import { finalPixels, leave } from './usePainting';

const TOOLS: { id: Tool; label: string; icon: LucideIcon }[] = [
  { id: 'select', label: 'Selecionar', icon: MousePointer2 },
  { id: 'crop', label: 'Cortar e girar', icon: Crop },
  { id: 'size', label: 'Tamanho', icon: Scaling },
  { id: 'adjust', label: 'Ajustes', icon: SlidersHorizontal },
  { id: 'arrow', label: 'Seta', icon: ArrowUpRight },
  { id: 'box', label: 'Retângulo', icon: Square },
  { id: 'text', label: 'Texto', icon: Type },
  { id: 'number', label: 'Número', icon: Hash },
  { id: 'hide', label: 'Esconder', icon: EyeOff },
];

const [SMALLEST, LARGEST] = [0.02, 16];

async function copy(): Promise<void> {
  finishWriting();
  await window.app.copyResult(await finalPixels());
  tell('Imagem copiada.');
}

export function startSaving(): void {
  finishWriting();
  if (useEditor.getState().editing) useEditor.setState({ saving: true });
}

function Workspace({ editing, active }: { editing: Editing; active: boolean }) {
  const state = useEditor();
  const { tool, zoom: chosen, comparing, saving, losing } = state;
  const box = useRef<HTMLDivElement>(null);
  const size = currentSize(state);
  const edits = editsOf(state);
  const fit = useFit(box, size);
  const zoom = chosen === 'fit' ? fit : chosen;
  const latest = useRef(zoom);
  latest.current = zoom;
  const setZoom = (value: number) => useEditor.setState({ zoom: Math.min(LARGEST, Math.max(SMALLEST, value)) });
  const zoomBy = useCallback((factor: number) => setZoom(latest.current * factor), []);
  useEditorKeys(active, { copy, zoomBy });
  const compare = () => useEditor.setState({ comparing: comparing === null ? 50 : null, selected: null });
  return (
    <main className="editor" hidden={!active} aria-label={`Editando ${editing.name}`}>
      <header className="editor-bar">
        <button className="icon-button" aria-label="Fechar a imagem" title="Fechar a imagem. As edições ficam guardadas" onClick={() => void leave()}>
          <X size={16} />
        </button>
        <strong className="picture-name" title={editing.name}>
          {editing.name}
        </strong>
        <span className="muted" data-testid="size">
          {size.width} × {size.height}
        </span>
        <span className="gap" />
        <button className="icon-button" aria-label="Desfazer" title="Desfazer (Ctrl+Z)" disabled={!canUndo(editing.history)} onClick={undoStep}>
          <Undo2 size={16} />
        </button>
        <button className="icon-button" aria-label="Refazer" title="Refazer (Ctrl+Shift+Z)" disabled={!canRedo(editing.history)} onClick={redoStep}>
          <Redo2 size={16} />
        </button>
        <button className="button" disabled={!isEdited(edits)} onClick={reset}>
          Voltar à original
        </button>
        <button className="button" aria-pressed={comparing !== null} onClick={compare}>
          <Columns2 size={15} aria-hidden /> Comparar
        </button>
        <button className="button" onClick={() => attempt(copy())}>
          <Copy size={15} aria-hidden /> Copiar
        </button>
        <button className="button" data-kind="primary" onClick={startSaving}>
          <Save size={15} aria-hidden /> Salvar
        </button>
      </header>
      <nav className="tools" aria-label="Ferramentas do editor">
        {TOOLS.map(({ id, label, icon: Icon }) => (
          <button key={id} aria-pressed={id === tool} aria-label={label} title={`${label} (${TOOL_KEYS[id]})`} onClick={() => pickTool(id)}>
            <Icon size={18} aria-hidden />
          </button>
        ))}
      </nav>
      <Stage editing={editing} size={size} zoom={zoom} onZoom={setZoom} box={box} />
      <aside className="side" aria-label="Opções da ferramenta">
        <div className="side-fields">
          <Panel editing={editing} size={size} />
        </div>
      </aside>
      <footer className="editor-foot">
        {comparing !== null && (
          <label className="comparing">
            Original
            <input type="range" aria-label="Quanto da original aparece" min={0} max={100} value={comparing} onChange={(event) => useEditor.setState({ comparing: event.target.valueAsNumber })} />
            Editada
          </label>
        )}
        <span className="gap" />
        <button className="icon-button" aria-label="Diminuir o zoom" title="Diminuir o zoom (-)" onClick={() => zoomBy(0.8)}>
          <ZoomOut size={16} />
        </button>
        <button className="zoom-value" title="Ver em 100% (1)" onClick={() => setZoom(1)}>
          {Math.round(zoom * 100)}%
        </button>
        <button className="icon-button" aria-label="Aumentar o zoom" title="Aumentar o zoom (+)" onClick={() => zoomBy(1.25)}>
          <ZoomIn size={16} />
        </button>
        <button className="icon-button" aria-label="Ver a imagem inteira" title="Ver a imagem inteira (0)" aria-pressed={chosen === 'fit'} onClick={() => useEditor.setState({ zoom: 'fit' })}>
          <Maximize size={16} />
        </button>
      </footer>
      {saving && <SaveDialog editing={editing} onClose={() => useEditor.setState({ saving: false })} />}
      {losing && (
        <ConfirmDialog title="Fechar sem guardar as últimas mudanças?" action="Fechar e perder" onConfirm={close} onClose={() => useEditor.setState({ losing: false })}>
          <p>Elas não puderam ser gravadas neste computador. Para não perder o resultado, cancele e use Salvar.</p>
        </ConfirmDialog>
      )}
    </main>
  );
}

function EmptyEditor({ active }: { active: boolean }) {
  useEditorKeys(active, { copy, zoomBy: () => {} });
  return <Home hidden={!active} />;
}

export function Editor({ active }: { active: boolean }) {
  const editing = useEditor((state) => state.editing);
  return editing ? <Workspace key={editing.work} editing={editing} active={active} /> : <EmptyEditor active={active} />;
}
