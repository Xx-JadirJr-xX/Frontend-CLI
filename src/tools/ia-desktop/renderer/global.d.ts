import type { IaDesktopBridge } from '../shared/ipc';

declare global {
  interface AppBridge extends IaDesktopBridge {}
}
