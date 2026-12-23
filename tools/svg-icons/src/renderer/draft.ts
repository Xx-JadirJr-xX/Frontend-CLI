import { create } from 'zustand';
import type { ProviderId } from '@platform/shared/provider';
import type { Ai, CreateRequest } from '@tool/shared/drawing';

/** What the user is writing and choosing. Still there when the program opens again. */
interface Draft {
  request: Omit<CreateRequest, 'image'>;
  /** What was being asked of each drawing. */
  wishes: Record<string, string>;
  provider: ProviderId | null;
  /** For each AI, in place of what the settings say. */
  models: Partial<Record<ProviderId, Omit<Ai, 'provider'>>>;
}

const KEY = 'svg-icons.draft';
const INITIAL: Draft = {
  request: { description: '', style: 'line', grid: 24, colors: [], variations: 2, like: null },
  wishes: {},
  provider: null,
  models: {},
};

function restore(): Draft {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Draft>;
    return { ...INITIAL, ...saved, request: { ...INITIAL.request, ...saved.request } };
  } catch {
    return INITIAL;
  }
}

export const useDraft = create<Draft>()(restore);
useDraft.subscribe((draft) => localStorage.setItem(KEY, JSON.stringify(draft)));

export const changeRequest = (changes: Partial<Draft['request']>) => useDraft.setState(({ request }) => ({ request: { ...request, ...changes } }));

export const setWish = (id: string, text: string) =>
  useDraft.setState(({ wishes }) => {
    const { [id]: _, ...rest } = wishes;
    return { wishes: text ? { ...rest, [id]: text } : rest };
  });
