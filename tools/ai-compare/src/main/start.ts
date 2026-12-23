import type { AppHost, RunningApp } from '@platform/main/app/run';
import { AI_COMPARE_CHANNELS, type AiCompareApi } from '@tool/shared/ipc';

/** Builds the services behind the tool. Everything the page sends has to be validated here. */
export function startAiCompare({ register }: AppHost): RunningApp {
  register<AiCompareApi>(AI_COMPARE_CHANNELS, { ping: async () => 'pong' });
  return { dispose: async () => {} };
}
