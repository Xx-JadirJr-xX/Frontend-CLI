import { join } from 'node:path';
import { app, BrowserWindow, dialog, globalShortcut, Menu, nativeTheme, Notification, shell, type MenuItemConstructorOptions } from 'electron';
import { EVENT_CHANNEL, type AppEvent } from '@shared/ipc';
import type { ProviderId } from '@shared/provider';
import type { SessionSnapshot, SessionStatus, UsageLimit } from '@shared/session';
import { Attachments } from './attachments';
import { GlobalShortcut } from './global-shortcut';
import { registerIpc } from './ipc';
import { notice } from './notifications';
import { ClaudeProvider } from './providers/claude';
import { CodexProvider } from './providers/codex';
import { RepositoryGuard } from './sessions/guard';
import { SessionManager } from './sessions/manager';
import { SettingsFile } from './settings';
import { Store } from './store';
import { secureInterface, securePreview } from './preview';
import { shrinkImage } from './shrink-image';
import { showTray } from './tray';
import { isWebUrl } from './validation';
import { followTheme, windowColors } from './window-colors';
import { Terminals } from './workspace/terminals';

let window: BrowserWindow | null = null;
let unsavedFiles = 0;
/** Set once nothing holds the app back, so its window closes for good. */
let quitting = false;

function broadcast(event: AppEvent): void {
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

const trayActions = {
  open: showWindow,
  newSession: () => {
    showWindow();
    broadcast({ type: 'new-session' });
  },
  quit: () => app.quit(),
};

/**
 * The menu is never shown, but its shortcuts work. Electron's own would close the
 * window or reload the page with keys the interface uses for other things.
 */
function setMenu(): void {
  const items: MenuItemConstructorOptions[] = [{ role: 'zoomIn' }, { role: 'zoomIn', accelerator: 'Ctrl+=' }, { role: 'zoomOut' }, { role: 'resetZoom' }, { role: 'togglefullscreen' }];
  if (!app.isPackaged) items.push({ role: 'reload' }, { role: 'toggleDevTools' });
  Menu.setApplicationMenu(Menu.buildFromTemplate([{ label: 'Exibir', submenu: items }]));
}

/** Tells the user about a conversation only when they are not looking at the app. */
function notify(session: SessionSnapshot, before: SessionStatus, after: SessionStatus): void {
  if (!window || window.isFocused()) return;
  const text = notice(session, before, after);
  if (!text) return;
  window.flashFrame(true);
  if (!Notification.isSupported()) return;
  const notification = new Notification(text);
  notification.on('click', () => {
    showWindow();
    broadcast({ type: 'show-session', sessionId: session.id });
  });
  notification.show();
}

/** Builds the services behind the interface and returns how to shut them down. */
function startServices(settings: SettingsFile, shortcut: GlobalShortcut): () => Promise<void> {
  const store = new Store(join(app.getPath('userData'), 'ia-desktop.db'));
  const limits = new Map<ProviderId, Map<string, UsageLimit>>();
  const onLimit = (provider: ProviderId) => (limit: UsageLimit) => {
    limits.set(provider, (limits.get(provider) ?? new Map()).set(limit.label, limit));
    broadcast({ type: 'limit', provider, limit });
  };
  const providers = {
    claude: new ClaudeProvider(onLimit('claude')),
    codex: new CodexProvider(app.getVersion(), onLimit('codex')),
  };
  const attachments = new Attachments(join(app.getPath('userData'), 'attachments'), shrinkImage);
  void attachments.removeOld();
  const guard = new RepositoryGuard();
  const sessions = new SessionManager({
    providers,
    broadcast: (sessionId, seq, event) => broadcast({ type: 'session', sessionId, seq, event }),
    recordUsage: (record) => store.recordUsage(record),
    onStatus: (...change) => {
      if (settings.get().notifications) notify(...change);
    },
    onNamed: ({ provider, nativeId, title }) => {
      if (nativeId) store.conversations.update({ provider, nativeId }, { title });
    },
    beforeWork: (cwd) => guard.assertFree(cwd),
  });
  const terminals = new Terminals({
    data: (id, data) => broadcast({ type: 'terminal-data', id, data }),
    exit: (id) => broadcast({ type: 'terminal-exit', id }),
  });
  // A page that loads again no longer knows which terminals it had.
  app.on('browser-window-created', (_, created) => created.webContents.on('did-navigate', () => terminals.dispose()));
  registerIpc({ window: () => window, providers, sessions, store, limits, terminals, guard, settings, shortcut, attachments, onUnsavedFiles: (count) => (unsavedFiles = count), worktreeHome: join(app.getPath('userData'), 'worktrees') });
  return async () => {
    terminals.dispose();
    await sessions.dispose();
    store.close();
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
    title: 'IA Desktop',
    titleBarStyle: 'hidden',
    ...windowColors(),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      // Only for the site preview. What it may do is decided in preview.ts.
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

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', showWindow);
  // Windows needs this name to show notifications.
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
    const stopServices = startServices(settings, shortcut);
    setMenu();
    secureInterface(join(__dirname, '../renderer'));
    securePreview();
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
      stopping ??= Promise.race([stopServices(), new Promise((resolve) => setTimeout(resolve, 3000))]).finally(() => {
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
