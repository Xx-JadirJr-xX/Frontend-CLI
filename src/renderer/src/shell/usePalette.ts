import { create } from 'zustand';

export type PaletteMode = 'commands' | 'conversations' | 'files';

/** Which list the palette shows. null while it is closed. */
export const usePalette = create<{ mode: PaletteMode | null; open: (mode: PaletteMode) => void; close: () => void }>()((set) => ({
  mode: null,
  open: (mode) => set({ mode }),
  close: () => set({ mode: null }),
}));
