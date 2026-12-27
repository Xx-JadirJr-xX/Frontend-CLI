import type { PrReviewerApi } from '@tool/shared/ipc';

declare global {
  interface AppBridge extends PrReviewerApi {}
}
