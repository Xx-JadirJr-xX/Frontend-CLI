import { join } from 'node:path';
import type { AppHost, RunningApp } from '@platform/main/app/run';
import { AI_TEST_GENERATOR_CHANNELS, type AiTestGeneratorApi } from '@tool/shared/ipc';
import { createApi } from './api';
import { Service } from './service';
import { Store } from './store';

/** Builds the services behind the tool. */
export function startAiTestGenerator(host: AppHost): RunningApp {
  const store = new Store(join(host.data, 'scenarios.db'));
  const service = new Service({ store, providers: host.providers, broadcast: host.broadcast });
  host.register<AiTestGeneratorApi>(AI_TEST_GENERATOR_CHANNELS, createApi(host, store, service));
  return {
    async dispose() {
      await service.jobs.stopAll();
      store.close();
    },
  };
}
