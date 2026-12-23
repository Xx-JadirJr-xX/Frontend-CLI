import { FolderOpen, Plus, Settings } from 'lucide-react';
import { EnvironmentScreen } from '@platform/renderer/agents/EnvironmentScreen';
import { useEnvironment } from '@platform/renderer/agents/useEnvironment';
import { attempt } from '@platform/renderer/notices';
import type { Command } from '@platform/renderer/palette/commands';
import { SettingsScreen } from '@platform/renderer/settings/SettingsScreen';
import { ToolFrame } from '@platform/renderer/shell/ToolFrame';
import { folderName } from '@platform/renderer/ui/format';
import { useActivity } from '@platform/renderer/useActivity';
import { useExport } from './ExportDialog';
import { NewSuite } from './NewSuite';
import { ProjectScreen } from './ProjectScreen';
import { Sidebar } from './Sidebar';
import { openSuite, pickProject, show, showTab, useTool } from './state';
import { SuiteScreen } from './SuiteScreen';
import { Welcome } from './Welcome';

const DOING = { generate: 'gerando cenários', automate: 'escrevendo testes', run: 'rodando testes' };

export function AiTestGenerator() {
  const { project, suite, view, jobs } = useTool();
  const environment = useEnvironment();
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

  const actions = (
    <>
      <button className="icon-button" aria-label="Escolher a pasta do projeto" title="Escolher a pasta do projeto (Ctrl+O)" onClick={() => attempt(pickProject())}>
        <FolderOpen size={16} />
      </button>
      {project && (
        <button className="icon-button" aria-label="Novos cenários" title="Novos cenários (Ctrl+N)" onClick={() => show('new')}>
          <Plus size={16} />
        </button>
      )}
      <button className="icon-button" aria-label="Configurações" title="Configurações (Ctrl+,)" onClick={() => show('settings')}>
        <Settings size={16} />
      </button>
    </>
  );

  const screen = () => {
    if (view === 'settings') return <SettingsScreen statuses={environment.statuses} />;
    if (view === 'environment') return <EnvironmentScreen {...environment} />;
    if (!project) return <Welcome />;
    if (view === 'suite' && suite) return <SuiteScreen key={suite.id} suite={suite} project={project} environment={environment} />;
    if (view === 'project') return <ProjectScreen project={project} />;
    return <NewSuite key={project.path} project={project} environment={environment} />;
  };

  return (
    <ToolFrame name={project ? `AI Test Generator · ${folderName(project.path)}` : 'AI Test Generator'} commands={commands} searchLabel="Buscar comandos e conjuntos" actions={actions}>
      <div className="generator" data-project={project ? '' : undefined}>
        {project && <Sidebar project={project} />}
        {screen()}
      </div>
    </ToolFrame>
  );
}
