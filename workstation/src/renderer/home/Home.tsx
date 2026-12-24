import { Cable, LayoutGrid, Settings } from 'lucide-react';
import { create } from 'zustand';
import { PROVIDER_IDS, isReady } from '@platform/shared/provider';
import { attempt } from '@platform/renderer/notices';
import { TOOLS } from '@platform/shared/tools';
import { PRODUCT_NAME } from '@platform/shared/product';
import { EnvironmentScreen } from '@platform/renderer/agents/EnvironmentScreen';
import { useEnvironment } from '@platform/renderer/agents/useEnvironment';
import type { Command } from '@platform/renderer/palette/commands';
import { SettingsScreen } from '@platform/renderer/settings/SettingsScreen';
import { ToolFrame } from '@platform/renderer/shell/ToolFrame';
import { Mark } from '../Mark';
import { AgentLinks } from './AgentLink';
import { ToolList } from './ToolList';
import { useTools } from './useTools';

type Page = 'tools' | 'environment' | 'settings';
const usePage = create<{ page: Page }>()(() => ({ page: 'tools' }));
const go = (page: Page) => usePage.setState({ page });

const PAGES: Command[] = [
  { id: 'tools', title: 'Ferramentas', run: () => go('tools') },
  { id: 'environment', title: 'Ambiente: verificar os CLIs', run: () => go('environment') },
  { id: 'settings', title: 'Configurações', shortcut: 'Ctrl+,', run: () => go('settings') },
];

/** Where the workstation opens: every tool, and what is common to all of them. */
export function Home() {
  const page = usePage((state) => state.page);
  const tools = useTools((state) => state.tools);
  const commands = [...tools.filter(({ installed }) => installed).map(({ id }) => ({ id: `open-${id}`, title: `Abrir ${TOOLS[id].name}`, run: () => attempt(window.app.openTool(id)) })), ...PAGES];
  const environment = useEnvironment();
  const missing = environment.checking ? 0 : PROVIDER_IDS.filter((id) => !isReady(environment.statuses[id])).length;
  return (
    <ToolFrame
      name={
        <>
          <Mark size={18} /> {PRODUCT_NAME}
        </>
      }
      commands={commands}
      searchLabel="Buscar ferramentas e comandos"
      home
    >
      <div className="home">
        <nav className="home-nav" aria-label={PRODUCT_NAME}>
          <button aria-current={page === 'tools'} onClick={() => go('tools')}>
            <LayoutGrid size={15} aria-hidden /> Ferramentas
          </button>
          <button aria-current={page === 'environment'} onClick={() => go('environment')}>
            <Cable size={15} aria-hidden /> Ambiente
            {missing > 0 && <span className="badge">{missing === 1 ? '1 pendência' : `${missing} pendências`}</span>}
          </button>
          <button aria-current={page === 'settings'} onClick={() => go('settings')}>
            <Settings size={15} aria-hidden /> Configurações
          </button>
        </nav>
        {page === 'environment' ? <EnvironmentScreen {...environment}><AgentLinks statuses={environment.statuses} /></EnvironmentScreen> : page === 'settings' ? <SettingsScreen statuses={environment.statuses} /> : <ToolList />}
      </div>
    </ToolFrame>
  );
}
