import type { KeyboardEvent } from 'react';
import type { SessionSnapshot } from '@platform/shared/session';
import { PANEL_TABS, useLayout, type PanelTab } from '../shell/layout';
import { askFocus, forgetFocus } from '../shell/focusRequest';
import { ChangesTab } from './ChangesTab';
import { FilesTab } from './FilesTab';
import { PreviewTab } from './PreviewTab';
import { SearchTab } from './SearchTab';
import { TerminalTab } from './TerminalTab';
import { UsageTab } from './UsageTab';

const ORDER = Object.keys(PANEL_TABS) as PanelTab[];

export function Panel({ session }: { session: SessionSnapshot }) {
  const tab = useLayout((state) => state.tab);
  const setTab = (next: PanelTab) => useLayout.setState({ tab: next });
  const move = (event: KeyboardEvent<HTMLElement>) => {
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    const next = ORDER[(ORDER.indexOf(tab) + step + ORDER.length) % ORDER.length]!;
    // The arrows go along the tabs, and the caret stays on them.
    forgetFocus();
    setTab(next);
    document.getElementById(`tab-${next}`)?.focus();
  };
  return (
    <aside className="panel" aria-label="Painel do projeto">
      <div className="tabs panel-tabs" role="tablist" onKeyDown={move}>
        {ORDER.map((id) => (
          <button
            key={id}
            id={`tab-${id}`}
            role="tab"
            aria-selected={tab === id}
            aria-controls="panel-body"
            tabIndex={tab === id ? 0 : -1}
            onClick={() => {
              askFocus(id);
              setTab(id);
            }}
          >
            {PANEL_TABS[id]}
          </button>
        ))}
      </div>
      <div className="panel-body" id="panel-body" role="tabpanel" aria-labelledby={`tab-${tab}`}>
        {tab === 'changes' && <ChangesTab session={session} />}
        {tab === 'files' && <FilesTab session={session} />}
        {tab === 'search' && <SearchTab session={session} />}
        {tab === 'terminal' && <TerminalTab sessionId={session.id} cwd={session.cwd} />}
        {tab === 'preview' && <PreviewTab session={session} />}
        {tab === 'usage' && <UsageTab session={session} />}
      </div>
    </aside>
  );
}
