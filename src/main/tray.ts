import { Menu, nativeImage, Tray } from 'electron';
import icon from '../../build/icon.png?asset';

interface Actions {
  open: () => void;
  newSession: () => void;
  quit: () => void;
}

let tray: Tray | null = null;

/** The icon next to the clock, there only while closing the window keeps the app running. */
export function showTray(shown: boolean, { open, newSession, quit }: Actions): void {
  if (shown === (tray !== null)) return;
  if (!shown) {
    tray?.destroy();
    tray = null;
    return;
  }
  tray = new Tray(nativeImage.createFromPath(icon).resize({ width: 32, height: 32, quality: 'best' }));
  tray.setToolTip('IA Desktop');
  tray.setContextMenu(
    Menu.buildFromTemplate([{ label: 'Abrir', click: open }, { label: 'Nova conversa', click: newSession }, { type: 'separator' }, { label: 'Sair', click: quit }]),
  );
  tray.on('click', open);
}
