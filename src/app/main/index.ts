import { join } from 'node:path';
import { app, BrowserWindow, dialog, globalShortcut, Menu, nativeTheme, shell, type MenuItemConstructorOptions } from 'electron';
import { createAgents } from '@platform/main/agents';
import { registerApi } from '@platform/main/ipc';
import { SettingsFile } from '@platform/main/settings';
import type { ToolHost } from '@platform/main/tool';
import { isWebUrl } from '@platform/main/validation';
import { EVENT_CHANNEL, PLATFORM_CHANNELS } from '@platform/shared/ipc';
import { PRODUCT_NAME } from '@platform/shared/product';
import { GlobalShortcut } from './global-shortcut';
import { platformApi } from './platform-api';
import { secureInterface } from './secure-interface';
import { MAIN_TOOLS } from './tools';
import { showTray } from './tray';
import { chooseDataFolder } from './user-data';
import { followTheme, windowColors } from './window-colors';

let window: BrowserWindow | null = null;
let unsavedFiles = 0;
/** Set once nothing holds the app back, so its window closes for good. */
let quitting = false;

function broadcast<E extends { type: string }>(event: E): void {
  if (window && !window.isDestroyed()) window.webContents.send(EVENT_CHANNEL, event);
}

function showWindow(): void {
  if (!window) return;
  if (window.isMinimized()) window.restore();
  window.show();
  window.focus();
}

/** Asks before losing what was typed in the editor. */
function mayClose(): boolean {
  if (!unsavedFiles || !window) return true;
  showWindow();
  const choice = dialog.showMessageBoxSync(window, {
    type: 'warning',
    message: unsavedFiles === 1 ? 'Há 1 arquivo com alterações não salvas.' : `Há ${unsavedFiles} arquivos com alterações não salvas.`,
    detail: 'Se você sair agora, elas serão perdidas.',
    buttons: ['Sair sem salvar', 'Continuar editando'],
    defaultId: 1,
    cancelId: 1,
    noLink: true,
  });
  return choice === 0;
}

/**
 * The menu is never shown, but its shortcuts work. Electron's own would close the
 * window or reload the page with keys the interface uses for other things.
 */
function setMenu(): void {
  const items: MenuItemConstructorOptions[] = [{ role: 'zoomIn' }, { role: 'zoomIn', accelerator: 'Ctrl+=' }, { role: 'zoomOut' }, { role: 'resetZoom' }, { role: 'togglefullscreen' }];
  if (!app.isPackaged) items.push({ role: 'reload' }, { role: 'toggleDevTools' });
  Menu.setApplicationMenu(Menu.buildFromTemplate([{ label: 'Exibir', submenu: items }]));
}

/** Starts what every tool uses, and then each of them. */
function startServices(settings: SettingsFile, shortcut: GlobalShortcut) {
  const agents = createAgents(app.getVersion(), broadcast);
  const getWindow = () => window;
  registerApi(getWindow, PLATFORM_CHANNELS, platformApi({ agents, settings, shortcut, onUnsavedFiles: (count) => (unsavedFiles = count) }));
  const host: ToolHost = {
    window: getWindow,
    showWindow,
    settings,
    providers: agents.providers,
    userData: app.getPath('userData'),
    broadcast,
    register: (channels, api) => registerApi(getWindow, channels, api),
  };
  const tools = MAIN_TOOLS.map((start) => start(host));
  return {
    trayItems: tools.flatMap(({ tray = [] }) => tray),
    async stop() {
      await Promise.allSettled(tools.map((tool) => tool.dispose()));
      agents.dispose();
    },
  };
}

function createWindow(settings: SettingsFile): void {
  window = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 920,
    minHeight: 600,
    show: false,
    autoHideMenuBar: true,
    title: PRODUCT_NAME,
    titleBarStyle: 'hidden',
    ...windowColors(),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      // Only for the site preview. What it may do is decided in the tool that has it.
      webviewTag: true,
    },
  });

  // The page never leaves the app: links open in the user's browser.
  window.webContents.setWindowOpenHandler(({ url }) => {
    if (isWebUrl(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });
  window.webContents.on('will-navigate', (event) => event.preventDefault());
  window.on('focus', () => window?.flashFrame(false));
  window.once('ready-to-show', () => window?.show());
  window.on('close', (event) => {
    if (quitting) return;
    if (settings.get().keepInTray) {
      event.preventDefault();
      window?.hide();
    } else if (!mayClose()) event.preventDefault();
  });
  // A page that loads again has nothing open.
  window.webContents.on('did-navigate', () => (unsavedFiles = 0));
  window.on('closed', () => (window = null));

  const devUrl = process.env.ELECTRON_RENDERER_URL;
  if (!app.isPackaged && devUrl) void window.loadURL(devUrl);
  else void window.loadFile(join(__dirname, '../renderer/index.html'));
}

chooseDataFolder();
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', showWindow);
  // Windows needs this to show notifications. The same as in electron-builder.yml.
  app.setAppUserModelId('br.iadesktop.app');
  void app.whenReady().then(() => {
    const settings = new SettingsFile(join(app.getPath('userData'), 'settings.json'), (changed) => {
      nativeTheme.themeSource = changed.theme;
      showTray(changed.keepInTray, trayActions);
      broadcast({ type: 'settings', settings: changed });
    });
    // Before the window exists, so it never flashes in the other theme.
    nativeTheme.themeSource = settings.get().theme;
    const shortcut = new GlobalShortcut(globalShortcut, () => {
      if (!window?.isFocused()) showWindow();
      else if (settings.get().keepInTray) window.hide();
      else window.minimize();
    });
    // If another program has it, the settings screen says so.
    shortcut.set(settings.get().globalShortcut);
    const services = startServices(settings, shortcut);
    const trayActions = { open: showWindow, items: services.trayItems, quit: () => app.quit() };
    setMenu();
    secureInterface(join(__dirname, '../renderer'));
    createWindow(settings);
    showTray(settings.get().keepInTray, trayActions);
    followTheme(() => window);
    app.on('activate', () => {
      if (!window) createWindow(settings);
    });
    // Leaves no CLI running behind. Never waits long enough to look like a hang.
    let stopping: Promise<unknown> | null = null;
    let stopped = false;
    app.on('before-quit', (event) => {
      if (stopped) return;
      event.preventDefault();
      if (!quitting && !mayClose()) return;
      quitting = true;
      window?.hide();
      stopping ??= Promise.race([services.stop(), new Promise((resolve) => setTimeout(resolve, 3000))]).finally(() => {
        stopped = true;
        // Electron ignores a request to quit made while it is still handling this one.
        setTimeout(() => app.quit(), 0);
      });
    });
  });
  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}
