import { Clapperboard, RefreshCw } from 'lucide-react';
import { useMemo } from 'react';
import { attempt } from '@platform/renderer/notices';
import type { Command } from '@platform/renderer/palette/commands';
import type { Place } from '@platform/renderer/shell/Rail';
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
  const places: Place[] = [
    { id: 'convert', label: 'Converter', icon: RefreshCw, isCurrent: tab === 'convert', shortcut: 'Ctrl+1', working: pending ? 'Há vídeos na fila' : null, run: () => show('convert') },
    { id: 'edit', label: 'Editar', icon: Clapperboard, isCurrent: tab === 'edit', shortcut: 'Ctrl+2', run: () => show('edit') },
  ];
  return (
    <ToolFrame
      name="Vídeo"
      commands={commands}
      searchLabel="Buscar comandos"
      places={places}
      status={tab === 'edit' && <QueueBar />}
    >
      <div className="shell">{tab === 'convert' ? <ConvertScreen /> : project ? <Editor project={project} /> : <ProjectList />}</div>
    </ToolFrame>
  );
}
