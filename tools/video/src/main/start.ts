import { join } from 'node:path';
import { app, dialog, ipcMain, powerSaveBlocker } from 'electron';
import type { AppHost, RunningApp } from '@platform/main/app/run';
import { DROP_CHANNEL, VIDEO_CHANNELS, type VideoApi } from '@tool/shared/ipc';
import { pendingOf, type JobsEvent, type Queue } from '@tool/shared/jobs';
import type { PreviewEvent } from '@tool/shared/media';
import { videoApi } from './api';
import { Encoders } from './ffmpeg/encoders';
import { Ffmpeg, findPrograms } from './ffmpeg/run';
import { Partials } from './jobs/partial';
import { JobQueue } from './jobs/queue';
import { Library } from './media/library';
import { Previews } from './media/previews';
import { serveMedia } from './media/protocol';
import { Preferences } from './preferences';
import { Projects } from './projects';
import { dropped } from './validation';

/** Without them there is nothing to open. */
function programs(): string {
  try {
    return findPrograms(__dirname);
  } catch (error) {
    dialog.showErrorBox('Vídeo', (error as Error).message);
    app.exit(1);
    throw error;
  }
}

/** Builds the services behind the tool. Everything the page sends is validated in `api.ts`. */
export function startVideo({ register, broadcast, window, showWindow, data }: AppHost): RunningApp {
  const ffmpeg = new Ffmpeg(programs());
  const encoders = new Encoders(ffmpeg);
  const partials = new Partials(join(data, 'parciais.json'));
  const library = new Library(ffmpeg);
  const previews = new Previews(join(data, 'previas'), library, ffmpeg, encoders, (id, progress) => broadcast<PreviewEvent>({ type: 'video:preview', id, progress }));
  const projects = new Projects(join(data, 'projetos'), library, ffmpeg);

  let awake: number | null = null;
  const onQueue = (state: Queue) => {
    broadcast<JobsEvent>({ type: 'video:jobs', queue: state });
    const pending = pendingOf(state);
    const working = pending.length > 0 && !state.paused;
    // The computer does not go to sleep in the middle of it.
    if (working && awake === null) awake = powerSaveBlocker.start('prevent-app-suspension');
    if (!working && awake !== null) {
      powerSaveBlocker.stop(awake);
      awake = null;
    }
    const target = window();
    if (!target || target.isDestroyed()) return;
    const current = pending.find((job) => job.state === 'running');
    target.setProgressBar(pending.length ? (current?.progress ?? 0) : -1, { mode: state.paused ? 'paused' : 'normal' });
    if (!pending.length && state.jobs.length && !target.isFocused()) target.flashFrame(true);
  };
  const queue = new JobQueue(onQueue);

  void partials.removeLeftovers().catch(console.error);
  void previews.tidy(true).catch(console.error);
  serveMedia((place, id) => previews.find(place, id));
  register<VideoApi>(VIDEO_CHANNELS, videoApi({ window, ffmpeg, encoders, partials, library, previews, queue, projects, preferences: new Preferences(join(data, 'preferencias.json')) }));
  // Not in the list above: the page has no way to call it with a path of its own.
  ipcMain.handle(DROP_CHANNEL, (event, paths: unknown) => {
    if (event.senderFrame !== window()?.webContents.mainFrame) throw new Error('Origem não autorizada.');
    return library.add(dropped.parse(paths));
  });

  // The window is made after this. Its first listener is the one that asks.
  app.once('browser-window-created', (_, created) => {
    let agreed = false;
    created.on('close', (event) => {
      const count = queue.pending;
      if (!count || agreed) return;
      showWindow();
      const answer = dialog.showMessageBoxSync(created, {
        type: 'warning',
        message: count === 1 ? 'Há 1 vídeo sendo feito.' : `Há ${count} vídeos na fila.`,
        detail: 'Se você sair agora, eles serão cancelados. Os que já ficaram prontos continuam na pasta.',
        buttons: ['Cancelar e sair', 'Continuar'],
        defaultId: 1,
        cancelId: 1,
        noLink: true,
      });
      if (answer === 0) agreed = true;
      else event.preventDefault();
    });
  });

  return {
    async dispose() {
      // The queue first, so that it says it was cancelled and removes what it was writing.
      await Promise.all([queue.stop(), ffmpeg.stop()]);
    },
  };
}
