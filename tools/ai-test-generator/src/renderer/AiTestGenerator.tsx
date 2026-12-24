import { Cable, FolderOpen, ListChecks, Settings, ShieldCheck } from 'lucide-react';
import type { CSSProperties } from 'react';
import { EnvironmentScreen } from '@platform/renderer/agents/EnvironmentScreen';
import { useEnvironment } from '@platform/renderer/agents/useEnvironment';
import { attempt } from '@platform/renderer/notices';
import type { Command } from '@platform/renderer/palette/commands';
import { SettingsScreen } from '@platform/renderer/settings/SettingsScreen';
import { pendingPlace, type Place } from '@platform/renderer/shell/Rail';
import { Splitter } from '@platform/renderer/shell/Splitter';
import { ToolFrame } from '@platform/renderer/shell/ToolFrame';
import { useStored } from '@platform/renderer/shell/useStored';
import { folderName } from '@platform/renderer/ui/format';
import { useActivity } from '@platform/renderer/useActivity';
import { PROVIDER_IDS, isReady } from '@platform/shared/provider';
import { useExport } from './ExportDialog';
import { NewSuite } from './NewSuite';
import { ProjectScreen } from './ProjectScreen';
import { Sidebar } from './Sidebar';
import { openSuite, pickProject, show, showTab, useTool } from './state';
import { SuiteScreen } from './SuiteScreen';
import { Welcome } from './Welcome';

const DOING = { generate: 'gerando cenários', automate: 'escrevendo testes', run: 'rodando testes' };

const SIDEBAR_WIDTH = 252;

export function AiTestGenerator() {
  const { project, suite, view, jobs } = useTool();
  const environment = useEnvironment();
  const [width, setWidth] = useStored('ai-test-generator.sidebar', SIDEBAR_WIDTH);
  const [first] = Object.values(jobs);
  useActivity(first ? { text: DOING[first.kind], tone: 'info' } : null);

  const commands: Command[] = [
    ...(project ? [{ id: 'new', title: 'Novos cenários', shortcut: 'Ctrl+N', run: () => show('new') }] : []),
    { id: 'open', title: 'Escolher a pasta do projeto', shortcut: 'Ctrl+O', run: () => attempt(pickProject()) },
    ...(project ? [{ id: 'project', title: 'Visão do projeto', shortcut: 'Ctrl+0', run: () => show('project') }] : []),
    ...(suite
      ? [
          { id: 'scenarios', title: 'Cenários deste conjunto', shortcut: 'Ctrl+1', run: () => showTab('scenarios') },
          { id: 'tests', title: 'Testes automatizados deste conjunto', shortcut: 'Ctrl+2', run: () => showTab('tests') },
          { id: 'runs', title: 'Execuções deste conjunto', shortcut: 'Ctrl+3', run: () => showTab('runs') },
          { id: 'export', title: 'Exportar os cenários', shortcut: 'Ctrl+E', run: () => useExport.setState({ open: true }) },
        ]
      : []),
    ...(project?.suites ?? []).map(({ id, title }) => ({ id: `suite-${id}`, title: `Abrir: ${title}`, run: () => attempt(openSuite(id)) })),
    { id: 'environment', title: 'Ambiente: Claude Code e Codex', run: () => show('environment') },
    { id: 'settings', title: 'Configurações', shortcut: 'Ctrl+,', run: () => show('settings') },
  ];

  const missing = environment.checking ? 0 : PROVIDER_IDS.filter((id) => !isReady(environment.statuses[id])).length;
  const isWork = view !== 'settings' && view !== 'environment';
  const places: Place[] = [
    ...(project
      ? [
          { id: 'scenarios', label: 'Cenários', icon: ListChecks, isCurrent: isWork && view !== 'project', run: () => show(suite ? 'suite' : 'new') },
          { id: 'project', label: 'Visão do projeto', icon: ShieldCheck, isCurrent: view === 'project', shortcut: 'Ctrl+0', run: () => show('project') },
        ]
      : [{ id: 'start', label: 'Início', icon: ListChecks, isCurrent: isWork, run: () => show('new') }]),
    { id: 'open', label: 'Escolher a pasta do projeto', icon: FolderOpen, shortcut: 'Ctrl+O', run: () => attempt(pickProject()) },
    { id: 'environment', label: 'Ambiente', icon: Cable, isCurrent: view === 'environment', waiting: pendingPlace(missing), atEnd: true, run: () => show('environment') },
    { id: 'settings', label: 'Configurações', icon: Settings, isCurrent: view === 'settings', shortcut: 'Ctrl+,', atEnd: true, run: () => show('settings') },
  ];

  const screen = () => {
    if (view === 'settings') return <SettingsScreen statuses={environment.statuses} />;
    if (view === 'environment') return <EnvironmentScreen {...environment} />;
    if (!project) return <Welcome />;
    if (view === 'suite' && suite) return <SuiteScreen key={suite.id} suite={suite} project={project} environment={environment} />;
    if (view === 'project') return <ProjectScreen project={project} />;
    return <NewSuite key={project.path} project={project} environment={environment} />;
  };

  return (
    <ToolFrame name={project ? `AI Test Generator · ${folderName(project.path)}` : 'AI Test Generator'} commands={commands} searchLabel="Buscar comandos e conjuntos" places={places}>
      <div className="shell generator" data-sidebar={project ? '' : undefined} style={{ '--sidebar': `${width}px` } as CSSProperties}>
        {project && (
          <>
            <Sidebar project={project} />
            <Splitter label="Largura da lista" side="left" value={width} min={200} max={480} keep={480} onChange={setWidth} onReset={() => setWidth(SIDEBAR_WIDTH)} />
          </>
        )}
        {screen()}
      </div>
    </ToolFrame>
  );
}
