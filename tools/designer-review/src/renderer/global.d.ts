import type { DesignerReviewApi } from '@tool/shared/ipc';

declare global {
  interface AppBridge extends DesignerReviewApi {}
}
