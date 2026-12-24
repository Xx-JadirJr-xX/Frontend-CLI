import { Images, WandSparkles } from 'lucide-react';
import { useCallback, useRef, useState, type DragEvent } from 'react';
import { attempt, tell } from '@platform/renderer/notices';
import type { Command } from '@platform/renderer/palette/commands';
import type { Place } from '@platform/renderer/shell/Rail';
import { ToolFrame } from '@platform/renderer/shell/ToolFrame';
import { addFolder, addPictures, Converter } from './convert/Converter';
import { addRows, convertAll } from './convert/store';
import { Editor, startSaving } from './editor/Editor';
import { openFile } from './editor/Home';
import { openWith, useEditor } from './editor/store';

type Mode = 'convert' | 'edit';

export function Image() {
  const [mode, setMode] = useState<Mode>('convert');
  const [dropping, setDropping] = useState(false);
  /** The events come from every element the files pass over. */
  const depth = useRef(0);
  const opened = useEditor((state) => state.editing !== null);

  const edit = useCallback((id: string) => {
    setMode('edit');
    attempt(openWith(() => window.app.openPicture(id)));
  }, []);

  const onDrag = (change: number) => (event: DragEvent) => {
    if (!event.dataTransfer.types.includes('Files')) return;
    event.preventDefault();
    depth.current += change;
    setDropping(depth.current > 0);
  };
  const onDrop = (event: DragEvent) => {
    event.preventDefault();
    depth.current = 0;
    setDropping(false);
    // The dialog in front of everything is about what is open now.
    if (document.querySelector('dialog[open]')) return;
    const files = [...event.dataTransfer.files];
    const [first] = files;
    if (!first) return;
    /** What comes from a page of the browser has no file. */
    const orExplain = <Result,>(result: Result | null): Result | null => {
      if (!result) tell('Arraste arquivos do computador. Para uma imagem de um site, copie-a e cole no editor.');
      return result;
    };
    if (mode === 'convert') return attempt(window.app.addDropped(files).then(orExplain).then(addRows));
    if (files.length > 1) return tell('O editor abre uma imagem de cada vez. Para várias, use Converter.');
    attempt(openWith(() => window.app.openDropped(first).then(orExplain)));
  };

  const commands: Command[] = [
    { id: 'convert', title: 'Ir para o conversor', shortcut: 'Alt+1', run: () => setMode('convert') },
    { id: 'edit', title: 'Ir para o editor', shortcut: 'Alt+2', run: () => setMode('edit') },
    ...(mode === 'convert'
      ? [
          { id: 'add', title: 'Adicionar imagens', shortcut: 'Ctrl+O', run: addPictures },
          { id: 'add-folder', title: 'Adicionar uma pasta', shortcut: 'Ctrl+Shift+O', run: addFolder },
          { id: 'start', title: 'Converter tudo', shortcut: 'Ctrl+Enter', run: () => attempt(convertAll()) },
        ]
      : [{ id: 'open', title: 'Abrir uma imagem', shortcut: 'Ctrl+O', run: openFile }, ...(opened ? [{ id: 'save', title: 'Salvar a imagem', shortcut: 'Ctrl+S', run: startSaving }] : [])]),
  ];
  const places: Place[] = [
    { id: 'convert', label: 'Converter', icon: Images, isCurrent: mode === 'convert', shortcut: 'Alt+1', run: () => setMode('convert') },
    { id: 'edit', label: 'Editar', icon: WandSparkles, isCurrent: mode === 'edit', shortcut: 'Alt+2', run: () => setMode('edit') },
  ];
  return (
    <ToolFrame name="Imagem" commands={commands} searchLabel="Buscar comandos" places={places}>
      <div className="shell image" onDragEnter={onDrag(1)} onDragLeave={onDrag(-1)} onDragOver={(event) => event.preventDefault()} onDrop={onDrop}>
        <Converter hidden={mode !== 'convert'} onEdit={edit} />
        <Editor active={mode === 'edit'} />
        {dropping && <div className="drop-target">{mode === 'convert' ? 'Solte para adicionar à lista' : 'Solte para editar'}</div>}
      </div>
    </ToolFrame>
  );
}
