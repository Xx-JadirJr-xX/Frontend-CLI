import type { PlatformBridge } from '@platform/shared/ipc';

declare global {
  /** What the preload script gives to the page. Each tool adds its part in its own `global.d.ts`. */
  interface AppBridge extends PlatformBridge {}

  interface Window {
    app: AppBridge;
  }
}
