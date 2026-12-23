import { Clapperboard, RefreshCw } from 'lucide-react';
import { useMemo } from 'react';
import { attempt } from '@platform/renderer/notices';
import type { Command } from '@platform/renderer/palette/commands';
import { ToolFrame } from '@platform/renderer/shell/ToolFrame';
import { useActivity } from '@platform/renderer/useActivity';
import { pendingOf } from '@tool/shared/jobs';
import { ConvertScreen, pickFiles } from './convert/ConvertScreen';
import { pickClips, SHORTCUTS } from './editor/actions';
import { Editor } from './editor/Editor';
import { ProjectList } from './editor/ProjectList';
import { newProject, useEditor } from './editor/store';
import { QueueBar } from './queue/QueueBar';
import { show, useVideo } from './state';

const TABS = [
  { id: 'convert', name: 'Converter', Icon: RefreshCw },
  { id: 'edit', name: 'Editar', Icon: Clapperboard },
] as const;

export function Video() {
  const tab = useVideo((state) => state.tab);
  const queue = useVideo((state) => state.queue);
  const project = useEditor((state) => state.project);
  const pending = pendingOf(queue).length;
  useActivity(pending ? { text: queue.paused ? 'fila de vídeos pausada' : pending === 1 ? 'fazendo 1 vídeo' : `fazendo ${pending} vídeos`, tone: 'info' } : null);
  const editing = tab === 'edit' && project !== null;
  const commands = useMemo<Command[]>(
    () => [
      { id: 'convert', title: 'Ir para o conversor', shortcut: 'Ctrl+1', run: () => show('convert') },
      { id: 'edit', title: 'Ir para o editor', shortcut: 'Ctrl+2', run: () => show('edit') },
      { id: 'add', title: 'Adicionar vídeos', shortcut: 'Ctrl+O', run: editing ? pickClips : pickFiles },
      {
        id: 'new',
        title: 'Novo projeto de edição',
        shortcut: 'Ctrl+N',
        run: () => {
          newProject();
          show('edit');
        },
      },
      ...(pending ? [{ id: 'pause', title: queue.paused ? 'Continuar a fila' : 'Pausar a fila', run: () => attempt(queue.paused ? window.app.resumeQueue() : window.app.pauseQueue()) }] : []),
      // Their keys are not given as shortcuts here: these ones do not work while something is typed.
      ...(editing ? SHORTCUTS.filter(({ hidden }) => !hidden).map(({ keys, title, run }) => ({ id: `edit-${keys}`, title: `${title} (${keys.replace('ArrowLeft', '←').replace('ArrowRight', '→')})`, run })) : []),
    ],
    [editing, pending, queue.paused],
  );
  return (
    <ToolFrame
      name="Vídeo"
      commands={commands}
      searchLabel="Buscar comandos"
      actions={
        <nav className="tabs" aria-label="Partes da ferramenta">
          {TABS.map(({ id, name, Icon }) => (
            <button key={id} aria-current={tab === id ? 'page' : undefined} onClick={() => show(id)}>
              <Icon size={14} aria-hidden /> {name}
            </button>
          ))}
        </nav>
      }
    >
      {tab === 'convert' ? <ConvertScreen /> : project ? <Editor project={project} /> : <ProjectList />}
      {tab === 'edit' && <QueueBar />}
    </ToolFrame>
  );
}
