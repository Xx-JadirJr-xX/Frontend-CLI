import { create } from 'zustand';

/** Which side areas are open. Shared because the title bar, shortcuts and menus all change it. */
interface Layout {
  sidebar: boolean;
  panel: boolean;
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
  ...saved(),
  toggle(area) {
    set({ [area]: !get()[area] });
    const { sidebar, panel } = get();
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ sidebar, panel }));
  },
}));
