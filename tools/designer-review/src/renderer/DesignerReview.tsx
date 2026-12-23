import type { Command } from '@platform/renderer/palette/commands';
import { attempt } from '@platform/renderer/notices';
import { ToolFrame } from '@platform/renderer/shell/ToolFrame';
import { useActivity } from '@platform/renderer/useActivity';
import { House, LoaderCircle } from 'lucide-react';
import { statusOf } from '@tool/shared/model';
import { HomeScreen } from './home/HomeScreen';
import { NewReview } from './home/NewReview';
import { useAiStatuses } from './project/AiPicker';
import { ProjectScreen } from './project/ProjectScreen';
import { goHome, openScreen, runScreens, select, startCreating, useReview } from './store';

/** Goes to the next open finding of the screen, or to the one before. */
function step(direction: 1 | -1): void {
  const { project, results, screenId, selected } = useReview.getState();
  const open = (screenId && project && results[screenId]?.result.findings.filter((finding) => statusOf(screenId, finding, project.decisions) === 'open')) || [];
  if (!open.length) return;
  const at = open.findIndex(({ key }) => key === selected);
  select(open[at < 0 ? (direction > 0 ? 0 : open.length - 1) : (at + direction + open.length) % open.length]!.key);
}

export function DesignerReview() {
  const { project, creating, work, screenId, recording, links } = useReview();
  useAiStatuses();
  useActivity(work ? { text: work.text.slice(0, 200), tone: work.waits ? 'warn' : 'info' } : recording ? { text: 'Gravando os passos', tone: 'info' } : null);
  const commands: Command[] = [
    { id: 'new', title: 'Nova revisão', shortcut: 'Ctrl+N', run: startCreating },
    ...(project
      ? [
          { id: 'home', title: 'Todas as revisões', shortcut: 'Alt+Home', run: goHome },
          { id: 'run', title: 'Comparar esta tela', shortcut: 'F5', run: () => screenId && attempt(runScreens([screenId], false)) },
          { id: 'run-all', title: `Comparar todas as telas${links ? ' e testar as ligações' : ''}`, shortcut: 'Shift+F5', run: () => attempt(runScreens(project.screens.map(({ id }) => id), links)) },
          { id: 'next', title: 'Próximo achado', shortcut: 'F8', run: () => step(1) },
          { id: 'previous', title: 'Achado anterior', shortcut: 'Shift+F8', run: () => step(-1) },
          ...project.screens.map(({ id, title }) => ({ id: `screen-${id}`, title: `Ir para a tela ${title}`, run: () => openScreen(id) })),
        ]
      : []),
  ];
  return (
    <ToolFrame
      name={project ? project.name : 'Designer Review'}
      commands={commands}
      searchLabel="Buscar comandos e telas"
      actions={
        project && (
          <button className="icon-button" aria-label="Todas as revisões" title="Todas as revisões (Alt+Home)" onClick={goHome}>
            <House size={16} />
          </button>
        )
      }
    >
      {project ? <ProjectScreen project={project} /> : creating ? <NewReview /> : <HomeScreen />}
      <WorkBar />
    </ToolFrame>
  );
}

/** What is being done, with a way to stop it. */
function WorkBar() {
  const work = useReview((state) => state.work);
  if (!work) return null;
  return (
    <div className="work-bar" role="status" data-waits={work.waits || undefined}>
      {!work.waits && <LoaderCircle size={15} className="spin" aria-hidden />}
      <span>{work.text}</span>
      {work.waits && (
        <button className="button" data-kind="primary" onClick={() => attempt(window.app.goOn())}>
          Continuar
        </button>
      )}
      <button className="button" onClick={() => attempt(window.app.stop())}>
        Parar
      </button>
    </div>
  );
}
