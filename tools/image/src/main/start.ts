import type { AppHost, RunningApp } from '@platform/main/app/run';
import { IMAGE_CHANNELS, type ImageApi } from '@tool/shared/ipc';

/** Builds the services behind the tool. Everything the page sends has to be validated here. */
export function startImage({ register }: AppHost): RunningApp {
  register<ImageApi>(IMAGE_CHANNELS, { ping: async () => 'pong' });
  return { dispose: async () => {} };
}
