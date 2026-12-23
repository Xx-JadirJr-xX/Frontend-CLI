import type { AppHost, RunningApp } from '@platform/main/app/run';
import { AI_TEST_GENERATOR_CHANNELS, type AiTestGeneratorApi } from '@tool/shared/ipc';

/** Builds the services behind the tool. Everything the page sends has to be validated here. */
export function startAiTestGenerator({ register }: AppHost): RunningApp {
  register<AiTestGeneratorApi>(AI_TEST_GENERATOR_CHANNELS, { ping: async () => 'pong' });
  return { dispose: async () => {} };
}
