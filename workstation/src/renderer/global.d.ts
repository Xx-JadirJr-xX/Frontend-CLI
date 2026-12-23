import type { WorkstationApi } from '@tool/shared/ipc';

declare global {
  interface AppBridge extends WorkstationApi {}
}
