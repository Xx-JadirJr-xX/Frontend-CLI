import { create } from 'zustand';
import { attempt, tell } from '@platform/renderer/notices';
import type { Choice, NewSource, PrReviewerEvent, ReviewSummary } from '@tool/shared/ipc';
import type { Review } from '@tool/shared/review';
import { chosenOptions } from './options';

/** What was filled in for a new review. A `Choice` is of the main process, which knows the path. */
export interface Draft {
  from: 'github' | 'folder';
  address: string;
  choice: Choice | null;
  base: string;
  head: string;
}
const EMPTY: Draft = { from: 'github', address: '', choice: null, base: 'main', head: '' };
export type Tab = 'verdict' | 'scenarios' | 'findings' | 'design' | 'log';

interface State {
  reviews: ReviewSummary[] | null;
  review: Review | null;
  creating: boolean;
  /** Stays while the user goes somewhere else, until the review begins. */
  draft: Draft;
  tab: Tab;
}
export const useReviews = create<State>()(() => ({ reviews: null, review: null, creating: false, draft: EMPTY, tab: 'verdict' }));
const { getState: get, setState: set } = useReviews;

export const load = async (): Promise<void> => set({ reviews: await window.app.listReviews() });
export const isRunning = ({ endedAt }: Review) => endedAt === null;
export const openTab = (tab: Tab) => set({ tab });
export const changeDraft = (change: Partial<Draft>) => set(({ draft }) => ({ draft: { ...draft, ...change } }));

export function goHome(): void {
  set({ review: null, creating: false });
  attempt(load());
}
export const startCreating = () => set({ creating: true, review: null });
export async function openReview(id: string): Promise<void> {
  set({ review: await window.app.openReview(id), creating: false, tab: 'verdict' });
}
export async function startReview(source: NewSource): Promise<void> {
  const review = await window.app.startReview(source, chosenOptions());
  // What it told while this answer was on its way is newer.
  set(({ review: shown, draft }) => ({ review: shown?.id === review.id ? shown : review, creating: false, tab: 'verdict', draft: 'again' in source ? draft : EMPTY }));
}

export function follow(): void {
  attempt(load());
  window.app.onEvent<PrReviewerEvent>(({ type, review }) => {
    if (type !== 'pr-review') return;
    const { review: shown, reviews, creating } = get();
    if (shown?.id === review.id) set({ review });
    if (isRunning(review)) {
      if (!reviews?.some(({ id }) => id === review.id)) attempt(load());
      return;
    }
    if (shown?.id !== review.id) tell('A revisão da PR terminou.');
    if (!creating) attempt(load());
  });
}
