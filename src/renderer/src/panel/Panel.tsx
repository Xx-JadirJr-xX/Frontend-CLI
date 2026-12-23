import { useState, type KeyboardEvent } from 'react';
import type { SessionSnapshot } from '@shared/session';
import { ChangesTab } from './ChangesTab';
import { FilesTab } from './FilesTab';
import { TerminalTab } from './TerminalTab';
import { UsageTab } from './UsageTab';

const TABS = { changes: 'Alterações', files: 'Arquivos', terminal: 'Terminal', usage: 'Uso' };
type Tab = keyof typeof TABS;
const ORDER = Object.keys(TABS) as Tab[];

export function Panel({ session }: { session: SessionSnapshot }) {
  const [tab, setTab] = useState<Tab>('changes');
  const move = (event: KeyboardEvent<HTMLElement>) => {
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    const next = ORDER[(ORDER.indexOf(tab) + step + ORDER.length) % ORDER.length]!;
    setTab(next);
    document.getElementById(`tab-${next}`)?.focus();
  };
  return (
    <aside className="panel" aria-label="Painel do projeto">
      <div className="panel-tabs" role="tablist" onKeyDown={move}>
        {ORDER.map((id) => (
          <button
            key={id}
            id={`tab-${id}`}
            role="tab"
            aria-selected={tab === id}
            aria-controls="panel-body"
            tabIndex={tab === id ? 0 : -1}
            onClick={() => setTab(id)}
          >
            {TABS[id]}
          </button>
        ))}
      </div>
      <div className="panel-body" id="panel-body" role="tabpanel" aria-labelledby={`tab-${tab}`}>
        {tab === 'changes' && <ChangesTab session={session} />}
        {tab === 'files' && <FilesTab cwd={session.cwd} />}
        {tab === 'terminal' && <TerminalTab sessionId={session.id} cwd={session.cwd} />}
        {tab === 'usage' && <UsageTab session={session} />}
      </div>
    </aside>
  );
}
