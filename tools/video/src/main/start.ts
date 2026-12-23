import type { AppHost, RunningApp } from '@platform/main/app/run';
import { VIDEO_CHANNELS, type VideoApi } from '@tool/shared/ipc';

/** Builds the services behind the tool. Everything the page sends has to be validated here. */
export function startVideo({ register }: AppHost): RunningApp {
  register<VideoApi>(VIDEO_CHANNELS, { ping: async () => 'pong' });
  return { dispose: async () => {} };
}
