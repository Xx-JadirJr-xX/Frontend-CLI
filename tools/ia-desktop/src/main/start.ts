import { join } from 'node:path';
import { app, Notification } from 'electron';
import { Attachments } from '@platform/main/attachments';
import { shrinkImage } from '@platform/main/shrink-image';
import type { AppHost, RunningApp } from '@platform/main/app/run';
import type { SessionSnapshot, SessionStatus } from '@platform/shared/session';
import { ATTACH_PATH_CHANNEL, IA_DESKTOP_CHANNELS, type IaDesktopApi, type IaDesktopEvent } from '@tool/shared/ipc';
import { iaDesktopApi } from './ipc';
import { notice } from './notifications';
import { securePreview } from './preview';
import { RepositoryGuard } from './sessions/guard';
import { SessionManager } from './sessions/manager';
import { Store } from './store';
import * as valid from './validation';
import { Terminals } from './workspace/terminals';

/** Builds the services behind IA Desktop. The names of its files date from when it was the whole program. */
export function startIaDesktop(host: AppHost): RunningApp {
  const { settings, providers, folders, data } = host;
  const broadcast = (event: IaDesktopEvent) => host.broadcast(event);

  /** Tells the user about a conversation only when they are not looking at the app. */
  const notify = (session: SessionSnapshot, before: SessionStatus, after: SessionStatus) => {
    const window = host.window();
    if (!window || window.isFocused()) return;
    const text = notice(session, before, after);
    if (!text) return;
    window.flashFrame(true);
    if (!Notification.isSupported()) return;
    const notification = new Notification(text);
    notification.on('click', () => {
      host.showWindow();
      broadcast({ type: 'show-session', sessionId: session.id });
    });
    notification.show();
  };

  securePreview();
  const store = new Store(join(data, 'ia-desktop.db'));
  // From when each tool did not yet share the folders the user trusts.
  store.trustedFolders().forEach(({ path, usedAt }) => folders.trust(path, usedAt));
  const attachments = new Attachments(join(data, 'attachments'), shrinkImage);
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

  host.register<IaDesktopApi>(IA_DESKTOP_CHANNELS, iaDesktopApi({ window: () => host.window(), providers, sessions, store, folders, terminals, guard, attachments, worktreeHome: join(data, 'worktrees') }));
  // For the preload script only, which finds out the path of a file the user dropped.
  host.register({ attachPath: ATTACH_PATH_CHANNEL }, { attachPath: async (path: unknown) => attachments.addFile(valid.path.parse(path)) });

  return {
    tray: [
      {
        label: 'Nova conversa',
        click: () => {
          host.showWindow();
          broadcast({ type: 'new-session' });
        },
      },
    ],
    async dispose() {
      terminals.dispose();
      await sessions.dispose();
      store.close();
    },
  };
}
