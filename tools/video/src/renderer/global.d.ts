import type { VideoApi } from '@tool/shared/ipc';

declare global {
  interface AppBridge extends VideoApi {}
}
