import type { AiCompareApi } from '@tool/shared/ipc';

declare global {
  interface AppBridge extends AiCompareApi {}
}
