import type { ImageApi } from '@tool/shared/ipc';

declare global {
  interface AppBridge extends ImageApi {}
}
