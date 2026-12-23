import type { Attachment, SessionSnapshot } from '@shared/session';

/** How a conversation is known after it is closed, when its id in the app is gone. */
export const lasting = ({ provider, nativeId }: Pick<SessionSnapshot, 'provider' | 'nativeId'>) => (nativeId ? `${provider}:${nativeId}` : null);

export interface Drafts {
  drafts: Record<string, string>;
  attachments: Record<string, Attachment[]>;
}

/** Moves what was not sent from one name of a conversation to the other. */
export function moveDraft({ drafts, attachments }: Drafts, from: string, to: string | null): Drafts {
  const { [from]: text = '', ...otherDrafts } = drafts;
  const { [from]: files = [], ...otherFiles } = attachments;
  if (!to || (!text && !files.length)) return { drafts: otherDrafts, attachments: otherFiles };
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

export function saveDrafts({ drafts, attachments }: Drafts, sessions: Record<string, SessionSnapshot>): void {
  const store = <T extends { length: number }>(storage: Storage, name: string, values: Record<string, T>) => {
    const kept = Object.entries(values).flatMap(([id, value]) => {
      const key = sessions[id] ? lasting(sessions[id]) : id;
      return key && value.length ? [[key, value]] : [];
    });
    storage.setItem(name, JSON.stringify(Object.fromEntries(kept)));
  };
  store(localStorage, TEXTS, drafts);
  store(sessionStorage, FILES, attachments);
}
