import type { IaDesktopBridge } from '@tool/shared/ipc';

declare global {
  interface AppBridge extends IaDesktopBridge {}
}
