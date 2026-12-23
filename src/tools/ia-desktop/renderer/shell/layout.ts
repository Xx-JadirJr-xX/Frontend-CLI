import { create } from 'zustand';
import { askFocus } from './focusRequest';

/** What is open around the conversation. Shared because the title bar, shortcuts and menus all change it. */
export const PANEL_TABS = { changes: 'Alterações', files: 'Arquivos', search: 'Buscar', terminal: 'Terminal', preview: 'Prévia', usage: 'Uso' };
export type PanelTab = keyof typeof PANEL_TABS;

interface Layout {
  sidebar: boolean;
  panel: boolean;
  tab: PanelTab;
  /** The panel was closed to make room for a second conversation, and comes back after it. */
  makingRoom: boolean;
  setSplit: (split: boolean) => void;
  /** Also opens the panel. Asking for the tab that is showing closes it. */
  openTab: (tab: PanelTab) => void;
  toggle: (area: 'sidebar' | 'panel') => void;
}

const STORAGE_KEY = 'ia-desktop.layout.open';

function saved(): Partial<Pick<Layout, 'sidebar' | 'panel'>> {
  try {
    const { sidebar, panel } = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') as Record<string, unknown>;
    // Where version 0.1.0 kept the choice about the panel.
    if (typeof panel !== 'boolean' && localStorage.getItem('ia-desktop.panel') === 'closed') return { panel: false };
    return { ...(typeof sidebar === 'boolean' && { sidebar }), ...(typeof panel === 'boolean' && { panel }) };
  } catch {
    return {};
  }
}

export const useLayout = create<Layout>()((set, get) => ({
  sidebar: true,
  panel: true,
  tab: 'changes',
  makingRoom: false,
  setSplit(split) {
    if (split && get().panel) set({ panel: false, makingRoom: true });
    else if (!split && get().makingRoom) set({ panel: true, makingRoom: false });
  },
  openTab(tab) {
    const showing = get().panel && get().tab === tab;
    if (!showing) askFocus(tab);
    set({ tab });
    if (showing || !get().panel) get().toggle('panel');
  },
  ...saved(),
  toggle(area) {
    set({ [area]: !get()[area], ...(area === 'panel' && { makingRoom: false }) });
    const { sidebar, panel, makingRoom } = get();
    // Closed only to make room is not what the user chose.
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ sidebar, panel: panel || makingRoom }));
  },
}));
