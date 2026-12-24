import { Cable, ChartColumn, Columns2 } from 'lucide-react';
import { useEffect, useRef, type CSSProperties } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { EnvironmentScreen } from '@platform/renderer/agents/EnvironmentScreen';
import { useEnvironment } from '@platform/renderer/agents/useEnvironment';
import { attempt } from '@platform/renderer/notices';
import type { Command } from '@platform/renderer/palette/commands';
import { pendingPlace, type Place } from '@platform/renderer/shell/Rail';
import { Splitter } from '@platform/renderer/shell/Splitter';
import { ToolFrame } from '@platform/renderer/shell/ToolFrame';
import { useStored } from '@platform/renderer/shell/useStored';
import { useActivity } from '@platform/renderer/useActivity';
import { PROVIDER_IDS, isReady } from '@platform/shared/provider';
import { ComparisonScreen } from './ComparisonScreen';
import { NewComparison } from './NewComparison';
import { Scoreboard } from './Scoreboard';
import { Sidebar } from './Sidebar';
import { changeLook, exportOpen, show, useApp } from './store';
import { useModelLists } from './useModelLists';

const SIDEBAR_WIDTH = 264;

function useCommands(): Command[] {
  const { view, loaded, work, look, history } = useApp(useShallow(({ view, open, work, look, history }) => ({ view, loaded: open !== null, work, look, history })));
  return [
    { id: 'new', title: 'Nova comparação', shortcut: 'Ctrl+N', run: () => show({ screen: 'new' }) },
    ...(view.screen === 'new' ? [{ id: 'compare', title: 'Comparar', shortcut: 'Ctrl+Enter', run: () => document.querySelector<HTMLFormElement>('.new-comparison form')?.requestSubmit() }] : []),
    ...(work ? [{ id: 'stop', title: work.what === 'judge' ? 'Parar a avaliação' : 'Parar todas as respostas', shortcut: 'Ctrl+.', run: () => attempt(window.app.stop(null)) }] : []),
    ...(loaded
      ? [
          { id: 'differences', title: look.differences ? 'Mostrar as respostas em colunas' : 'Mostrar as diferenças entre duas respostas', shortcut: 'Ctrl+D', run: () => changeLook({ differences: !look.differences }) },
          { id: 'plain', title: look.plain ? 'Mostrar as respostas formatadas' : 'Mostrar as respostas como texto', run: () => changeLook({ plain: !look.plain }) },
          { id: 'together', title: look.together ? 'Rolar cada coluna sozinha' : 'Rolar as colunas juntas', run: () => changeLook({ together: !look.together }) },
          { id: 'export', title: 'Exportar esta comparação', shortcut: 'Ctrl+E', run: () => attempt(exportOpen()) },
        ]
      : []),
    { id: 'scoreboard', title: 'Placar', run: () => show({ screen: 'scoreboard' }) },
    { id: 'environment', title: 'Ambiente: as IAs instaladas', run: () => show({ screen: 'environment' }) },
    ...history.map(({ id, title }) => ({ id, title, run: () => show({ screen: 'comparison', id }) })),
  ];
}

export function AiCompare() {
  const { view, work, history } = useApp(useShallow(({ view, work, history }) => ({ view, work, history })));
  const environment = useEnvironment();
  const { statuses, checking } = environment;
  const models = useModelLists(checking);
  const [width, setWidth] = useStored('ai-compare.sidebar', SIDEBAR_WIDTH);
  const greeted = useRef(false);

  useEffect(() => useApp.setState({ statuses }), [statuses]);
  // With no CLI ready there is nothing to compare, so the first screen explains what is missing.
  useEffect(() => {
    if (checking || greeted.current) return;
    greeted.current = true;
    if (useApp.getState().view.screen === 'new' && !PROVIDER_IDS.some((id) => isReady(statuses[id]))) show({ screen: 'environment' });
  }, [checking, statuses]);

  const asked = history.find(({ id }) => id === work?.comparison)?.answers.length;
  useActivity(work && { tone: 'info', text: work.what === 'judge' ? 'Avaliando respostas' : asked ? `Comparando ${asked} modelos` : 'Comparando modelos' });
  const commands = useCommands();
  /** The comparison the user was looking at, to come back to from the scoreboard. */
  const comparing = useRef<typeof view>({ screen: 'new' });
  if (view.screen === 'new' || view.screen === 'comparison') comparing.current = view;
  const missing = PROVIDER_IDS.filter((id) => statuses[id] && !isReady(statuses[id])).length;
  const places: Place[] = [
    { id: 'comparisons', label: 'Comparações', icon: Columns2, isCurrent: comparing.current === view, run: () => show(comparing.current) },
    { id: 'scoreboard', label: 'Placar', icon: ChartColumn, isCurrent: view.screen === 'scoreboard', run: () => show({ screen: 'scoreboard' }) },
    { id: 'environment', label: 'Ambiente', icon: Cable, isCurrent: view.screen === 'environment', waiting: pendingPlace(missing), atEnd: true, run: () => show({ screen: 'environment' }) },
  ];
  return (
    <ToolFrame name="AI Compare" commands={commands} places={places} searchLabel="Buscar comandos e comparações">
      <div className="shell" data-sidebar style={{ '--sidebar': `${width}px` } as CSSProperties}>
        <Sidebar />
        <Splitter label="Largura da lista" side="left" value={width} min={200} max={480} keep={480} onChange={setWidth} onReset={() => setWidth(SIDEBAR_WIDTH)} />
        {view.screen === 'new' ? (
          <NewComparison models={models} />
        ) : view.screen === 'scoreboard' ? (
          <Scoreboard />
        ) : view.screen === 'environment' ? (
          <EnvironmentScreen {...environment} />
        ) : (
          <ComparisonScreen models={models} />
        )}
      </div>
    </ToolFrame>
  );
}
