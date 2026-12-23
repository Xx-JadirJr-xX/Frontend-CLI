import type { Attachment, SessionSnapshot } from '@platform/shared/session';

/** How a conversation is known after it is closed, when its id in the app is gone. */
export const lasting = ({ provider, nativeId }: Pick<SessionSnapshot, 'provider' | 'nativeId'>) => (nativeId ? `${provider}:${nativeId}` : null);

/** The message that begins a new conversation. */
export const NEW_DRAFT = 'new';

/**
 * Where to keep what belongs to a conversation that is not open. Before its first answer it has no
 * id to be found by again, so its message becomes the one of the next conversation.
 */
export const shelf = (session: Pick<SessionSnapshot, 'provider' | 'nativeId'>) => lasting(session) ?? NEW_DRAFT;

export interface Drafts {
  drafts: Record<string, string>;
  attachments: Record<string, Attachment[]>;
}

/** Moves what was not sent from one name of a conversation to the other. */
export function moveDraft({ drafts, attachments }: Drafts, from: string, to: string): Drafts {
  const { [from]: text = '', ...otherDrafts } = drafts;
  const { [from]: files = [], ...otherFiles } = attachments;
  if (!text && !files.length) return { drafts: otherDrafts, attachments: otherFiles };
  return {
    drafts: { ...otherDrafts, [to]: joinText(otherDrafts[to], text) },
    attachments: { ...otherFiles, [to]: [...(otherFiles[to] ?? []), ...files] },
  };
}

export const joinText = (...texts: (string | undefined)[]) => texts.filter((text) => text?.trim()).join('\n\n');

const TEXTS = 'ia-desktop.drafts';
const FILES = 'ia-desktop.draft-attachments';

function parse<T>(storage: Storage, name: string): Record<string, T> {
  try {
    return (JSON.parse(storage.getItem(name) ?? '{}') ?? {}) as Record<string, T>;
  } catch {
    return {};
  }
}

/** Texts outlive the app. Attachments only a reload of the page, like the ids they are known by. */
export const savedDrafts = (): Drafts => ({ drafts: parse(localStorage, TEXTS), attachments: parse(sessionStorage, FILES) });

/** As they are once every conversation is closed. */
export const shelved = (drafts: Drafts, sessions: SessionSnapshot[]): Drafts => sessions.reduce((all, session) => moveDraft(all, session.id, shelf(session)), drafts);

export function saveDrafts(open: Drafts, sessions: Record<string, SessionSnapshot>): void {
  const { drafts, attachments } = shelved({ drafts: open.drafts, attachments: open.attachments }, Object.values(sessions));
  const store = (storage: Storage, name: string, values: Record<string, { length: number }>) =>
    storage.setItem(name, JSON.stringify(Object.fromEntries(Object.entries(values).filter(([, { length }]) => length))));
  store(localStorage, TEXTS, drafts);
  store(sessionStorage, FILES, attachments);
}
