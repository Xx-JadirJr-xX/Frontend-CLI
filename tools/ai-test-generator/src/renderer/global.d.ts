import type { AiTestGeneratorApi } from '@tool/shared/ipc';

declare global {
  interface AppBridge extends AiTestGeneratorApi {}
}
