import { Cable, FolderInput, Library as LibraryIcon, Sparkles } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { EnvironmentScreen } from '@platform/renderer/agents/EnvironmentScreen';
import { useEnvironment } from '@platform/renderer/agents/useEnvironment';
import { attempt } from '@platform/renderer/notices';
import type { Command } from '@platform/renderer/palette/commands';
import { pendingPlace, type Place } from '@platform/renderer/shell/Rail';
import { ToolFrame } from '@platform/renderer/shell/ToolFrame';
import { useActivity } from '@platform/renderer/useActivity';
import { PROVIDER_IDS, isReady } from '@platform/shared/provider';
import { useStatuses } from './AiPicker';
import { CreateForm } from './create/CreateForm';
import { Creations } from './create/Creations';
import { DrawingScreen } from './editor/DrawingScreen';
import { Library } from './Library';
import { bringCode, bringFiles, go, move, useApp, type EditorTab } from './store';

export function SvgIcons() {
  const { screen, from, open, working } = useApp();
  const environment = useEnvironment();
  const { statuses, checking } = environment;
  useEffect(() => useStatuses.setState({ statuses, checking }), [statuses, checking]);
  const picker = useRef<HTMLInputElement>(null);
  const importFile = () => picker.current?.click();
  const changing = Object.values(open).filter(({ job }) => job).length + (working ? 1 : 0);
  useActivity(changing ? { text: changing === 1 ? 'Desenhando' : `${changing} desenhos em andamento`, tone: 'info' } : null);
  const dropping = useOutside();

  const drawing = screen.name === 'drawing' ? open[screen.id] : undefined;
  const drawingId = drawing?.id;
  const commands = useMemo((): Command[] => {
    const tab = (id: EditorTab, title: string, shortcut: string): Command => ({ id: `tab-${id}`, title, shortcut, run: () => useApp.setState({ tab: id }) });
    return [
      { id: 'create', title: 'Novo desenho', shortcut: 'Ctrl+N', run: () => go({ name: 'create' }) },
      { id: 'library', title: 'Biblioteca', shortcut: 'Ctrl+K', run: () => go({ name: 'library' }) },
      { id: 'import', title: 'Importar SVG', shortcut: 'Ctrl+O', run: importFile },
      { id: 'environment', title: 'Situação das IAs', run: () => go({ name: 'environment' }) },
      ...(drawingId
        ? [
            tab('adjust', 'Ajustar o desenho', 'Ctrl+1'),
            tab('code', 'Editar o código', 'Ctrl+2'),
            tab('export', 'Exportar o desenho', 'Ctrl+3'),
            { id: 'undo', title: 'Desfazer no desenho', run: () => move(drawingId, -1) },
            { id: 'redo', title: 'Refazer no desenho', run: () => move(drawingId, 1) },
          ]
        : []),
    ];
  }, [drawingId]);

  /** The drawing goes with the place it was opened from. */
  const at = screen.name === 'drawing' ? from : screen.name;
  const missing = checking ? 0 : PROVIDER_IDS.filter((id) => !isReady(statuses[id])).length;
  const places: Place[] = [
    { id: 'create', label: 'Criar', icon: Sparkles, isCurrent: at === 'create', shortcut: 'Ctrl+N', run: () => go({ name: 'create' }) },
    { id: 'library', label: 'Biblioteca', icon: LibraryIcon, isCurrent: at === 'library', shortcut: 'Ctrl+K', run: () => go({ name: 'library' }) },
    { id: 'import', label: 'Importar', icon: FolderInput, shortcut: 'Ctrl+O', run: importFile },
    { id: 'environment', label: 'Ambiente', icon: Cable, isCurrent: at === 'environment', waiting: pendingPlace(missing), atEnd: true, run: () => go({ name: 'environment' }) },
  ];
  return (
    <ToolFrame
      name="SVG e ícones"
      commands={commands}
      searchLabel="Buscar comandos"
      places={places}
    >
      <div className="shell">
        {screen.name === 'create' && (
          <main className="create">
            <h1 className="visually-hidden">Criar um desenho</h1>
            <CreateForm />
            <Creations />
          </main>
        )}
        {screen.name === 'library' && <Library onImport={importFile} />}
        {screen.name === 'environment' && <EnvironmentScreen {...environment} />}
        {drawing && <DrawingScreen key={drawing.id} drawing={drawing} />}
        <input
          ref={picker}
          hidden
          multiple
          type="file"
          data-testid="import-file"
          accept=".svg,.svgz,image/svg+xml,image/png,image/jpeg,image/gif,image/webp"
          onChange={(event) => {
            attempt(bringFiles([...(event.target.files ?? [])]));
            // The same file can be chosen again.
            event.target.value = '';
          }}
        />
        {dropping && (
          <div className="drop">
            <p>Solte um SVG para importar, ou uma imagem para a IA redesenhar</p>
          </div>
        )}
      </div>
    </ToolFrame>
  );
}

/** What is dropped or pasted anywhere in the window. True while something is over it. */
function useOutside(): boolean {
  const [over, setOver] = useState(false);
  useEffect(() => {
    const hasFiles = (event: DragEvent) => event.dataTransfer?.types.includes('Files') ?? false;
    const onDragOver = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      setOver(true);
    };
    const onDragLeave = (event: DragEvent) => {
      if (!event.relatedTarget) setOver(false);
    };
    const onDrop = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      setOver(false);
      attempt(bringFiles([...event.dataTransfer!.files]));
    };
    const onPaste = (event: ClipboardEvent) => {
      const files = [...(event.clipboardData?.files ?? [])];
      const typing = (event.target as Element | null)?.closest?.('input, textarea, .cm-editor');
      const text = event.clipboardData?.getData('text/plain') ?? '';
      if (files.length) attempt(bringFiles(files));
      // In a field it is text like any other.
      else if (!typing && /^\s*(?:<\?xml|<!--|<!doctype svg|<svg)/i.test(text)) attempt(bringCode(text));
      else return;
      event.preventDefault();
    };
    window.addEventListener('dragover', onDragOver);
    window.addEventListener('dragleave', onDragLeave);
    window.addEventListener('drop', onDrop);
    window.addEventListener('paste', onPaste);
    return () => {
      window.removeEventListener('dragover', onDragOver);
      window.removeEventListener('dragleave', onDragLeave);
      window.removeEventListener('drop', onDrop);
      window.removeEventListener('paste', onPaste);
    };
  }, []);
  return over;
}
