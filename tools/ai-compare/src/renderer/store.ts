import { create } from 'zustand';
import { attempt, tell } from '@platform/renderer/notices';
import { errorText } from '@platform/renderer/ui/format';
import type { EnvStatus, ProviderId } from '@platform/shared/provider';
import { MAX_ATTACHMENTS } from '@platform/shared/session';
import { DEFAULT_CRITERIA, type Comparison, type Draft, type Summary, type Work } from '@tool/shared/comparison';
import type { AiCompareEvent } from '@tool/shared/ipc';
import { afterSending } from './draft';

export type View = { screen: 'new' } | { screen: 'comparison'; id: string } | { screen: 'scoreboard' } | { screen: 'environment' };

/** How the answers are shown. The same for every comparison, and kept from one time to the next. */
export interface Look {
  differences: boolean;
  plain: boolean;
  together: boolean;
}

interface State {
  view: View;
  history: Summary[];
  /** The one on the screen. null while it loads. */
  open: Comparison | null;
  work: Work | null;
  draft: Draft;
  /** Files still on their way in. */
  attaching: number;
  starting: boolean;
  look: Look;
  statuses: Partial<Record<ProviderId, EnvStatus>>;
}

const LOOK = 'ai-compare.look';
function savedLook(): Look {
  const usual: Look = { differences: false, plain: false, together: true };
  try {
    return { ...usual, ...(JSON.parse(localStorage.getItem(LOOK) ?? '{}') as Partial<Look>), differences: false };
  } catch {
    return usual;
  }
}

export const useApp = create<State>()(() => ({
  view: { screen: 'new' },
  history: [],
  open: null,
  work: null,
  draft: { prompt: '', kind: 'other', attachments: [], participants: [], criteria: DEFAULT_CRITERIA },
  attaching: 0,
  starting: false,
  look: savedLook(),
  statuses: {},
}));

const { getState: get, setState: set } = useApp;

export function changeLook(changes: Partial<Look>): void {
  const look = { ...get().look, ...changes };
  localStorage.setItem(LOOK, JSON.stringify(look));
  set({ look });
}

let saving: ReturnType<typeof setTimeout> | null = null;

function saveDraft(): void {
  if (saving) clearTimeout(saving);
  saving = null;
  const { draft } = get();
  attempt(window.app.saveDraft({ ...draft, attachments: draft.attachments.map(({ id }) => id) }));
}

export function changeDraft(changes: Partial<Draft>): void {
  set(({ draft }) => ({ draft: { ...draft, ...changes } }));
  saving ??= setTimeout(saveDraft, 300);
}

async function load(id: string): Promise<void> {
  const comparison = await window.app.getComparison(id);
  const { view } = get();
  if (view.screen === 'comparison' && view.id === id) set({ open: comparison });
}

export function show(view: View): void {
  const { open } = get();
  if (view.screen !== 'comparison') return set({ view, open: null });
  if (open?.id !== view.id) changeLook({ differences: false });
  set({ view, open: open?.id === view.id ? open : null });
  load(view.id).catch((error: unknown) => {
    set({ view: { screen: 'new' }, open: null });
    tell(errorText(error), 'error');
  });
}

const refresh = async () => set({ history: await window.app.listComparisons() });

function follow(event: AiCompareEvent): void {
  const { open } = get();
  const about = 'comparison' in event && open?.id === event.comparison ? open : null;
  switch (event.type) {
    case 'history':
      return attempt(refresh());
    case 'work':
      set({ work: event.work });
      // Whatever got lost on the way is there now.
      if (!event.work && open) attempt(load(open.id));
      return;
    case 'show-comparison':
      return show({ screen: 'comparison', id: event.comparison });
    case 'judged':
      return about ? attempt(load(about.id)) : undefined;
    case 'answer':
      if (about) set({ open: { ...about, answers: about.answers.map((answer) => (answer.id === event.answer.id ? event.answer : answer)) } });
      return;
    case 'answer-text': {
      const answer = about?.answers.find(({ id }) => id === event.answer);
      if (!about || !answer) return;
      // A piece is missing.
      if (answer.text.length < event.from) return attempt(load(about.id));
      const text = answer.text.slice(0, event.from) + event.text;
      const now = Date.now() - (answer.startedAt ?? Date.now());
      set({ open: { ...about, answers: about.answers.map((other) => (other === answer ? { ...answer, text, firstWord: answer.firstWord ?? now } : other)) } });
    }
  }
}

/** Before anything is drawn. */
export async function startApp(): Promise<void> {
  window.app.onEvent<AiCompareEvent>(follow);
  // What was typed in the last moment, when the window closes or loads again.
  window.addEventListener('pagehide', () => saving && saveDraft());
  const [history, draft, work] = await Promise.all([window.app.listComparisons(), window.app.getDraft(), window.app.getWork()]);
  set({ history, work, ...(draft && { draft }) });
  if (work) show({ screen: 'comparison', id: work.comparison });
}

/** Asks everyone, and leaves the form ready for another request to the same ones. */
export async function compare(): Promise<void> {
  const { draft, starting, attaching } = get();
  if (starting || attaching) return;
  set({ starting: true });
  try {
    const { prompt, kind, participants, attachments } = draft;
    const comparison = await window.app.startComparison({ prompt, kind, participants, attachments: attachments.map(({ id }) => id) });
    changeDraft(afterSending(get().draft, draft));
    set({ view: { screen: 'comparison', id: comparison.id }, open: comparison });
    changeLook({ differences: false });
    // It may have moved on since it was sent.
    attempt(load(comparison.id));
  } finally {
    set({ starting: false });
  }
}

/** Adds what was chosen, pasted or dropped to the request, which waits until all of it is ready. */
export async function attach(files: Iterable<File> | null): Promise<void> {
  const add = (list: Draft['attachments']) => {
    const all = [...get().draft.attachments, ...list];
    changeDraft({ attachments: all.slice(0, MAX_ATTACHMENTS) });
    if (all.length > MAX_ATTACHMENTS) throw new Error(`São no máximo ${MAX_ATTACHMENTS} anexos. Os últimos ficaram de fora.`);
  };
  set(({ attaching }) => ({ attaching: attaching + 1 }));
  try {
    if (!files) return add(await window.app.pickAttachments());
    // One at a time, so a batch of large pictures is never all in memory.
    for (const file of files) {
      const known = await window.app.attachFile(file);
      add([known ?? (await window.app.attachImage(file.name || 'imagem.png', new Uint8Array(await file.arrayBuffer())))]);
    }
  } finally {
    set(({ attaching }) => ({ attaching: attaching - 1 }));
  }
}

/** Puts an old request back in the form, to be changed or sent to others. */
export async function repeat({ id, prompt, kind, attachments, answers }: Comparison): Promise<void> {
  const kept = await window.app.reuseAttachments(id);
  if (kept.length < attachments.length) tell('Um dos anexos desta comparação não existe mais.', 'error');
  changeDraft({ prompt, kind, attachments: kept, participants: answers.map(({ provider, model, modelName, effort }) => ({ provider, model, modelName, effort })) });
  show({ screen: 'new' });
}

export async function exportOpen(): Promise<void> {
  const { open } = get();
  if (open && (await window.app.exportComparison(open.id))) tell('Comparação exportada.');
}
