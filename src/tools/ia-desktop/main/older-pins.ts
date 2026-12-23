import { normalize } from 'node:path';
import type { ProviderId } from '@platform/shared/provider';
import type { CliHistoryEntry } from '@platform/shared/session';

type Key = Pick<CliHistoryEntry, 'provider' | 'nativeId'>;

const keyOf = ({ provider, nativeId }: Key) => `${provider}:${nativeId}`;
const samePlace = (path: string) => normalize(path).toLowerCase();

/** What was not found may only have been out of reach for a moment. */
const RETRY_AFTER = 60_000;

/** The CLIs list only the latest conversations. One the user pinned stays in the list, however old. */
export class OlderPins {
  /** Being old, what is known of them stays right. */
  private readonly known = new Map<string, { at: number; entry: Promise<CliHistoryEntry | null> }>();

  constructor(
    private readonly pinned: () => Key[],
    private readonly find: (key: Key) => Promise<CliHistoryEntry | null>,
    private readonly now: () => number = Date.now,
  ) {}

  /** Those of these folders that are not in `listed`. Asks only the CLIs that are `working`. */
  async missing(listed: CliHistoryEntry[], folders: string[], working: ProviderId[]): Promise<CliHistoryEntry[]> {
    const present = new Set(listed.map(keyOf));
    // One that was used again is known better by the list, until it leaves it once more.
    for (const entry of listed) if (this.known.has(keyOf(entry))) this.remember(entry, Promise.resolve(entry));
    const wanted = this.pinned().filter((pin) => working.includes(pin.provider) && !present.has(keyOf(pin)));
    const found = await Promise.all(wanted.map((pin) => this.known.get(keyOf(pin))?.entry ?? this.remember(pin, this.find(pin).catch(() => null))));
    for (const [index, pin] of wanted.entries()) {
      const known = this.known.get(keyOf(pin));
      if (!found[index] && known && this.now() - known.at >= RETRY_AFTER) this.known.delete(keyOf(pin));
    }
    const here = new Set(folders.map(samePlace));
    return found.filter((entry) => entry !== null).filter(({ cwd }) => here.has(samePlace(cwd)));
  }

  private remember(key: Key, entry: Promise<CliHistoryEntry | null>): Promise<CliHistoryEntry | null> {
    this.known.set(keyOf(key), { at: this.now(), entry });
    return entry;
  }
}
