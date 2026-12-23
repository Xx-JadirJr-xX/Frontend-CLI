import type { Attachment } from '@platform/shared/session';
import type { AiCompareApi } from '@tool/shared/ipc';

declare global {
  interface AppBridge extends AiCompareApi {
    /** null for what has no file of its own, such as a picture from the clipboard. */
    attachFile(file: File): Promise<Attachment | null>;
  }
}
