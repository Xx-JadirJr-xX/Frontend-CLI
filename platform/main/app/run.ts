import { join } from 'node:path';
import { app, BrowserWindow, dialog, globalShortcut, Menu, nativeTheme, shell, type MenuItemConstructorOptions } from 'electron';
import { EVENT_CHANNEL, PLATFORM_CHANNELS } from '@platform/shared/ipc';
import type { ProviderId } from '@platform/shared/provider';
import type { Agents, CreateAgents } from '../agents';
import { Folders } from '../folders';
import { registerApi } from '../ipc';
import type { AgentProvider } from '../providers/types';
import { SettingsFile } from '../settings';
import { isWebUrl } from '../validation';
import { AgentDoor, type AgentHandler } from './agent-door';
import { platformApi } from './api';
import { GlobalShortcut } from './global-shortcut';
import { choosePlaces, type Places } from './places';
import { Presence } from './running';
import { secureInterface } from './secure-interface';
import { useShellPath } from './shell-path';
import { showSoon } from './show-soon';
import { showTray } from './tray';
import { followTheme, windowColors } from './window-colors';

/** What an app gets to build its own services with. */
export interface AppHost extends Places {
  window(): BrowserWindow | null;
  /** Brings the window to the front, from wherever it is. */
  showWindow(): void;
  settings: SettingsFile;
  /** The project folders the user trusts, common to every tool. */
  folders: Folders;
  /** The CLIs of the AIs, ready to start conversations. Fails in an app that did not ask for them. */
  providers: Record<ProviderId, AgentProvider>;
  broadcast<E extends { type: string }>(event: E): void;
  /** Answers what the interface asks. Only the app's own page gets an answer. */
  register<Api extends object>(channels: Record<keyof Api & string, string>, api: Api): void;
  /** Lets agents of outside use the app, with the actions that its package offers. */
  serveAgent(handler: AgentHandler): void;
}

export interface RunningApp {
  /** What the app adds to the menu of the icon next to the clock. */
  tray?: { label: string; click: () => void }[];
  /** Leaves nothing running behind. */
  dispose(): Promise<void>;
}

export interface AppOptions {
  /** The name of the folder of the tool. Its data is kept under this name, so it can never change. */
  id: string;
  name: string;
  version: string;
  /** Where the built main file is. The page and the preload script are found from it. */
  folder: string;
  /** A PNG for the window and the tray. */
  icon: string;
  /** `createAgents`, in an app that uses the AIs. The others do not carry their code. */
  agents?: CreateAgents;
  /** May stay next to the clock when its window closes, and be called by a shortcut from any program. */
  background?: boolean;
  /** Lets the page show other sites in a `<webview>`. The app has to decide what they may do. */
  webview?: boolean;
  start?: (host: AppHost) => RunningApp;
}

/** Not shown to anyone. The same as in electron-builder.yml. */
const APP_ID = 'br.iadesktop.app';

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

function createWindow({ id, name, folder, icon, webview = false, background = false }: AppOptions, settings: SettingsFile): void {
  window = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 920,
    minHeight: 600,
    show: false,
    autoHideMenuBar: true,
    title: name,
    icon,
    titleBarStyle: 'hidden',
    ...windowColors(),
    webPreferences: {
      preload: join(folder, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webviewTag: webview,
    },
  });

  // Each tool has its own place in the taskbar, and opens again from there.
  if (process.platform === 'win32' && app.isPackaged) {
    window.setAppDetails({ appId: `${APP_ID}.${id}`, relaunchCommand: `"${process.execPath}"${id === 'workstation' ? '' : ` --tool=${id}`}`, relaunchDisplayName: name });
  }

  // The page never leaves the app: links open in the user's browser.
  window.webContents.setWindowOpenHandler(({ url }) => {
    if (isWebUrl(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });
  window.webContents.on('will-navigate', (event) => event.preventDefault());
  window.on('focus', () => window?.flashFrame(false));
  showSoon(window);
  window.on('close', (event) => {
    if (quitting) return;
    if (background && settings.get().keepInTray) {
      event.preventDefault();
      window?.hide();
    } else if (!mayClose()) event.preventDefault();
  });
  // A page that loads again has nothing open.
  window.webContents.on('did-navigate', () => (unsavedFiles = 0));
  window.on('closed', () => (window = null));

  const devUrl = process.env.ELECTRON_RENDERER_URL;
  if (!app.isPackaged && devUrl) void window.loadURL(devUrl);
  else void window.loadFile(join(folder, '../renderer/index.html'));
}

/** Everything around an app: its window, its folders, the settings common to all, and leaving without a trace. */
export function runApp(options: AppOptions): void {
  const places = choosePlaces(options.id);
  if (!app.requestSingleInstanceLock()) return app.quit();
  app.on('second-instance', showWindow);
  // Windows needs this to show notifications.
  app.setAppUserModelId(APP_ID);
  // Asked before Electron is ready, so that it takes less time from the user.
  const path = useShellPath();
  void app.whenReady().then(async () => {
    await path;
    const presence = new Presence(places.root, options.id);
    const folders = new Folders(places.root);
    const settings = new SettingsFile(join(places.root, 'settings.json'), (changed) => {
      nativeTheme.themeSource = changed.theme;
      if (options.background) {
        shortcut?.set(changed.globalShortcut);
        showTray(changed.keepInTray, tray);
      }
      broadcast({ type: 'settings', settings: changed });
    });
    const unfollow = settings.follow();
    // Before the window exists, so it never flashes in the other theme.
    nativeTheme.themeSource = settings.get().theme;
    const shortcut = !options.background
      ? null
      : new GlobalShortcut(globalShortcut, () => {
          if (!window?.isFocused()) showWindow();
          else if (settings.get().keepInTray) window.hide();
          else window.minimize();
        });
    // If another program has it, the settings screen says so.
    shortcut?.set(settings.get().globalShortcut);

    const agents: Agents | null = options.agents?.(options.version, broadcast) ?? null;
    const getWindow = () => window;
    registerApi(getWindow, PLATFORM_CHANNELS, platformApi({ window: getWindow, settings, folders, presence, agents, shortcut, onUnsavedFiles: (count) => (unsavedFiles = count) }));
    let door: AgentDoor | null = null;
    const running = options.start?.({
      ...places,
      window: getWindow,
      showWindow,
      settings,
      folders,
      get providers() {
        if (!agents) throw new Error(`${options.name} started without the agents.`);
        return agents.providers;
      },
      broadcast,
      register: (channels, api) => registerApi(getWindow, channels, api),
      serveAgent(handler) {
        const opening = (door = new AgentDoor(handler));
        // Without it the app still works, only not for the agents.
        opening.open().then(() => presence.setDoor(opening.address), (error: unknown) => console.error(error));
      },
    });
    const tray = { name: options.name, icon: options.icon, open: showWindow, items: running?.tray ?? [], quit: () => app.quit() };
    setMenu();
    secureInterface(join(options.folder, '../renderer'));
    createWindow(options, settings);
    if (options.background) showTray(settings.get().keepInTray, tray);
    followTheme(getWindow);

    const stop = async () => {
      unfollow();
      door?.close();
      await running?.dispose();
      agents?.dispose();
      folders.close();
    };
    // Leaves no CLI running behind. Never waits long enough to look like a hang.
    let stopping: Promise<unknown> | null = null;
    let stopped = false;
    app.on('before-quit', (event) => {
      if (stopped) return;
      event.preventDefault();
      if (!quitting && !mayClose()) return;
      quitting = true;
      window?.hide();
      stopping ??= Promise.race([stop().catch(() => {}), new Promise((resolve) => setTimeout(resolve, 3000))]).finally(() => {
        stopped = true;
        presence.clear();
        // Electron ignores a request to quit made while it is still handling this one.
        setTimeout(() => app.quit(), 0);
      });
    });
  });
  app.on('window-all-closed', () => app.quit());
}
