import { Cable, LayoutGrid, Settings } from 'lucide-react';
import { useEffect } from 'react';
import { create } from 'zustand';
import { PROVIDER_IDS, isReady } from '@platform/shared/provider';
import { PRODUCT_NAME } from '@platform/shared/product';
import { EnvironmentScreen } from '@platform/renderer/agents/EnvironmentScreen';
import { useEnvironment } from '@platform/renderer/agents/useEnvironment';
import type { Command } from '@platform/renderer/palette/commands';
import { SettingsScreen } from '@platform/renderer/settings/SettingsScreen';
import { ToolFrame } from '@platform/renderer/shell/ToolFrame';
import { Mark } from '../Mark';
import { ToolList } from './ToolList';

type Page = 'tools' | 'environment' | 'settings';
const usePage = create<{ page: Page }>()(() => ({ page: 'tools' }));
const go = (page: Page) => usePage.setState({ page });

const COMMANDS: Command[] = [
  { id: 'home-tools', title: 'Ferramentas', run: () => go('tools') },
  { id: 'home-environment', title: 'Ambiente: verificar os CLIs', run: () => go('environment') },
  { id: 'home-settings', title: 'Configurações', shortcut: 'Ctrl+,', run: () => go('settings') },
];

/** Where the workstation opens: every tool, and what is common to all of them. */
export function Home() {
  const page = usePage((state) => state.page);
  // Coming back from a tool shows the tools again.
  useEffect(() => () => go('tools'), []);
  const environment = useEnvironment();
  const missing = environment.checking ? 0 : PROVIDER_IDS.filter((id) => !isReady(environment.statuses[id])).length;
  return (
    <ToolFrame
      name={
        <>
          <Mark size={18} /> {PRODUCT_NAME}
        </>
      }
      commands={COMMANDS}
      searchLabel="Buscar ferramentas e comandos"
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
        {page === 'environment' ? <EnvironmentScreen {...environment} /> : page === 'settings' ? <SettingsScreen statuses={environment.statuses} /> : <ToolList />}
      </div>
    </ToolFrame>
  );
}
