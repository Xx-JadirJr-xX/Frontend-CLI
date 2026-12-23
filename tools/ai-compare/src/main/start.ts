import { join } from 'node:path';
import { Notification } from 'electron';
import type { AppHost, RunningApp } from '@platform/main/app/run';
import { shrinkImage } from '@platform/main/shrink-image';
import { AI_COMPARE_CHANNELS, ATTACH_PATH_CHANNEL, type AiCompareApi, type AiCompareEvent } from '@tool/shared/ipc';
import { titleOf } from '@tool/shared/comparison';
import { aiCompareApi } from './api';
import { Runner } from './runner';
import { Store } from './store';
import { SupportFiles } from './support-files';
import * as valid from './validation';

/** Builds the services behind the tool. Everything the page sends is validated in `api.ts`. */
export function startAiCompare(host: AppHost): RunningApp {
  const { data, providers, settings } = host;
  const broadcast = (event: AiCompareEvent) => host.broadcast(event);
  const store = new Store(join(data, 'ai-compare.db'));
  const files = new SupportFiles(join(data, 'attachments'), shrinkImage);
  void files.clean(store.filesInUse()).catch(() => {});

  /** Only when the user is not looking. */
  const onFinished = (comparison: string, text: string) => {
    const window = host.window();
    if (!settings.get().notifications || !window || window.isFocused()) return;
    window.flashFrame(true);
    if (!Notification.isSupported()) return;
    const notification = new Notification({ title: text, body: titleOf(store.get(comparison).prompt) });
    notification.on('click', () => {
      host.showWindow();
      broadcast({ type: 'show-comparison', comparison });
    });
    notification.show();
  };
  const runner = new Runner({ providers, store, folder: join(data, 'work'), broadcast, onFinished });

  host.register<AiCompareApi>(AI_COMPARE_CHANNELS, aiCompareApi({ window: () => host.window(), store, files, runner }));
  // For the preload script only, which finds out the path of a file the user dropped.
  host.register({ attachPath: ATTACH_PATH_CHANNEL }, { attachPath: async (path: unknown) => files.addFile(valid.path.parse(path)) });

  return {
    async dispose() {
      await runner.dispose();
      store.close();
    },
  };
}
