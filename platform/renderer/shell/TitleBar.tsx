import { LayoutGrid, Search } from 'lucide-react';
import type { ReactNode } from 'react';
import { PRODUCT_NAME } from '@platform/shared/product';
import { attempt } from '../notices';
import { usePalette } from '../palette/usePalette';

/** Takes the place of the system title bar. The system draws its own buttons on the right. */
export function TitleBar({ name, searchLabel, actions, plain, home }: { name: ReactNode; searchLabel: string; actions: ReactNode; plain: boolean; home: boolean }) {
  const openPalette = usePalette((state) => state.open);
  return (
    <header className="titlebar">
      <div className="titlebar-start">
        {!home && (
          <button className="icon-button" aria-label={`Abrir a ${PRODUCT_NAME}`} title={`Abrir a ${PRODUCT_NAME} (Ctrl+Shift+H)`} onClick={() => attempt(window.app.openWorkstation())}>
            <LayoutGrid size={16} />
          </button>
        )}
        {actions}
        <span className="titlebar-name" title={typeof name === 'string' ? name : undefined}>
          {typeof name === 'string' ? <span>{name}</span> : name}
        </span>
      </div>
      {!plain && (
        <button className="titlebar-search" onClick={() => openPalette('commands')}>
          <Search size={14} aria-hidden /> <span>{searchLabel}</span>
          <kbd>Ctrl+Shift+P</kbd>
        </button>
      )}
    </header>
  );
}
