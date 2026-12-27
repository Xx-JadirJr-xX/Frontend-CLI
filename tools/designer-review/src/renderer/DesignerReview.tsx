import type { Command } from '@platform/renderer/palette/commands';
import { attempt } from '@platform/renderer/notices';
import type { Place } from '@platform/renderer/shell/Rail';
import { ToolFrame } from '@platform/renderer/shell/ToolFrame';
import { useActivity } from '@platform/renderer/useActivity';
import { House, Link2, ListChecks, LoaderCircle, Monitor } from 'lucide-react';
import { statusOf } from '@tool/shared/model';
import { nameOfSource } from '@platform/shared/pull';
import { HomeScreen } from './home/HomeScreen';
import { NewReview } from './home/NewReview';
import { useAiStatuses } from './project/AiPicker';
import { NewPull } from './pull/NewPull';
import { PullScreen } from './pull/PullScreen';
import { ProjectScreen } from './project/ProjectScreen';
import { goHome, openPanel, openScreen, runScreens, select, startCreating, useReview } from './store';

/** Goes to the next open finding of the screen, or to the one before. */
function step(direction: 1 | -1): void {
  const { project, results, screenId, selected } = useReview.getState();
  const open = (screenId && project && results[screenId]?.result.findings.filter((finding) => statusOf(screenId, finding, project.decisions) === 'open')) || [];
  if (!open.length) return;
  const at = open.findIndex(({ key }) => key === selected);
  select(open[at < 0 ? (direction > 0 ? 0 : open.length - 1) : (at + direction + open.length) % open.length]!.key);
}

export function DesignerReview() {
  const { project, pull, creating, work, screenId, panel, recording, links, chat } = useReview();
  useAiStatuses();
  useActivity(work ? { text: work.text.slice(0, 200), tone: work.waits ? 'warn' : 'info' } : recording ? { text: 'Gravando os passos', tone: 'info' } : null);
  const commands: Command[] = [
    { id: 'new', title: 'Nova revisão', shortcut: 'Ctrl+N', run: () => startCreating() },
    { id: 'new-pull', title: 'Revisar um pull request', shortcut: 'Ctrl+Shift+N', run: () => startCreating('pull') },
    ...(pull ? [{ id: 'home', title: 'Todas as revisões', shortcut: 'Alt+Home', run: goHome }] : []),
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
  const isReviewing = project !== null && chat?.projectId === project.id && chat.running && !chat.closed;
  // Without a screen to show, the prototype is what there is to see.
  const shown = project && panel === null && !project.screens.some(({ id }) => id === screenId) ? 'reference' : panel;
  const places: Place[] = [
    { id: 'home', label: 'Todas as revisões', icon: House, isCurrent: !project && !pull, shortcut: 'Alt+Home', run: goHome },
    ...(project
      ? [
          { id: 'screens', label: 'Telas', icon: Monitor, isCurrent: shown === null, run: () => openPanel(null) },
          { id: 'coverage', label: 'Cobertura', icon: ListChecks, isCurrent: shown === 'coverage', working: isReviewing ? 'A IA está revisando' : null, run: () => openPanel('coverage') },
          { id: 'reference', label: 'Protótipo e aplicação', icon: Link2, isCurrent: shown === 'reference', run: () => openPanel('reference') },
        ]
      : []),
  ];
  return (
    <ToolFrame
      name={project ? project.name : pull ? pull.info?.title || nameOfSource(pull.source) : 'Designer Review'}
      commands={commands}
      searchLabel="Buscar comandos e telas"
      places={places}
    >
      {project ? <ProjectScreen project={project} /> : <div className="shell">{pull ? <PullScreen key={pull.id} pull={pull} /> : creating === 'pull' ? <NewPull /> : creating ? <NewReview /> : <HomeScreen />}</div>}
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
