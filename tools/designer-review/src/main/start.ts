import type { AppHost, RunningApp } from '@platform/main/app/run';
import { DESIGNER_REVIEW_CHANNELS, type DesignerReviewApi } from '@tool/shared/ipc';

/** Builds the services behind the tool. Everything the page sends has to be validated here. */
export function startDesignerReview({ register }: AppHost): RunningApp {
  register<DesignerReviewApi>(DESIGNER_REVIEW_CHANNELS, { ping: async () => 'pong' });
  return { dispose: async () => {} };
}
