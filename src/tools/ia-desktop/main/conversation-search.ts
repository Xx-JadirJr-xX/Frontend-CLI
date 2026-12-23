import { applyEvent, type SessionEvent, type SessionSnapshot } from '@platform/shared/session';
import type { ConversationHit, HistoryEntry } from '@tools/ia-desktop/shared/workspace';
import type { Conversations } from './store/conversations';

/** A search answers within this time with what it has read so far. The next one goes on from there. */
const READING_TIME = 2500;
const RETRY_AFTER = 60_000;
const MAX_HITS = 30;
/** Commands and their output are left out: they would drown what was said. */
const MAX_TEXT = 400_000;

export function conversationText(events: SessionEvent[]): string {
  const { items } = events.reduce(applyEvent, { items: [], requests: [], plan: [], seq: 0 } as unknown as SessionSnapshot);
  return items
    .flatMap((item) => (item.kind === 'user' || item.kind === 'assistant' ? [item.text] : []))
    .join('\n')
    .slice(-MAX_TEXT);
}

interface Sources {
  history: () => Promise<HistoryEntry[]>;
  read: (entry: HistoryEntry) => Promise<SessionEvent[]>;
}

const keyOf = ({ provider, nativeId }: Pick<HistoryEntry, 'provider' | 'nativeId'>) => `${provider}:${nativeId}`;

/** Reads the conversations when they are first searched for, and again only when they change. */
export class ConversationSearch {
  /** Those being read, which may take longer than one search waits. */
  private readonly reading = new Map<string, Promise<void>>();
  /** Those that could not be read, and when to try again. What was known of them stays searchable. */
  private readonly retryAt = new Map<string, number>();

  constructor(
    private readonly conversations: Conversations,
    private readonly sources: Sources,
    private readonly readingTime = READING_TIME,
  ) {}

  async search(query: string): Promise<{ hits: ConversationHit[]; unread: number }> {
    const entries = await this.sources.history();
    const pending = this.conversations
      .outdated(entries)
      .filter((entry) => (this.retryAt.get(keyOf(entry)) ?? 0) <= Date.now())
      .sort((a, b) => b.updatedAt - a.updatedAt);
    let expired = false;
    const deadline = new Promise<void>((resolve) => {
      setTimeout(() => {
        expired = true;
        resolve();
      }, this.readingTime);
    });
    let read = 0;
    for (const entry of pending) {
      await Promise.race([this.read(entry), deadline]);
      if (expired) break;
      read += 1;
    }
    const byKey = new Map(entries.map((entry) => [keyOf(entry), entry]));
    const hits = this.conversations
      .search(query, MAX_HITS, (hit) => byKey.has(keyOf(hit)))
      .map(({ snippet, ...hit }) => ({ entry: byKey.get(keyOf(hit))!, snippet }));
    return { hits, unread: pending.length - read };
  }

  private read(entry: HistoryEntry): Promise<void> {
    const key = keyOf(entry);
    const reading =
      this.reading.get(key) ??
      this.sources
        .read(entry)
        .then(
          (events) => this.conversations.index(entry, conversationText(events)),
          () => void this.retryAt.set(key, Date.now() + RETRY_AFTER),
        )
        .finally(() => this.reading.delete(key));
    this.reading.set(key, reading);
    return reading;
  }
}
