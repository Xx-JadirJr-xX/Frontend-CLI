import type { SvgIconsApi } from '@tool/shared/ipc';

declare global {
  interface AppBridge extends SvgIconsApi {}
}
