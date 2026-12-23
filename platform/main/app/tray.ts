import { Menu, nativeImage, Tray } from 'electron';

interface TrayMenu {
  name: string;
  /** A PNG file. */
  icon: string;
  open: () => void;
  /** What the app adds. */
  items: { label: string; click: () => void }[];
  quit: () => void;
}

let tray: Tray | null = null;

/** The icon next to the clock, there only while closing the window keeps the app running. */
export function showTray(shown: boolean, { name, icon, open, items, quit }: TrayMenu): void {
  if (shown === (tray !== null)) return;
  if (!shown) {
    tray?.destroy();
    tray = null;
    return;
  }
  tray = new Tray(nativeImage.createFromPath(icon).resize({ width: 32, height: 32, quality: 'best' }));
  tray.setToolTip(name);
  tray.setContextMenu(
    Menu.buildFromTemplate([{ label: 'Abrir', click: open }, ...items, { type: 'separator' }, { label: 'Sair', click: quit }]),
  );
  tray.on('click', open);
}
