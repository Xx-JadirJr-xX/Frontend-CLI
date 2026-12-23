/** What the interface can ask the main process to do, besides what the platform offers. */
export interface DesignerReviewApi {
  ping(): Promise<string>;
}

export const DESIGNER_REVIEW_CHANNELS = {
  ping: 'designer-review:ping',
} as const satisfies Record<keyof DesignerReviewApi, string>;
