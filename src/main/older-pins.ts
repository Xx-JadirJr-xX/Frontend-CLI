import { normalize } from 'node:path';
import type { ProviderId } from '@shared/provider';
import type { CliHistoryEntry } from '@shared/workspace';

type Key = Pick<CliHistoryEntry, 'provider' | 'nativeId'>;

const keyOf = ({ provider, nativeId }: Key) => `${provider}:${nativeId}`;
const samePlace = (path: string) => normalize(path).toLowerCase();

/** The CLIs list only the latest conversations. One the user pinned stays in the list, however old. */
export class OlderPins {
  /** Being old, what is known of them stays right. */
  private readonly known = new Map<string, Promise<CliHistoryEntry | null>>();

  constructor(
    private readonly pinned: () => Key[],
    private readonly find: (key: Key) => Promise<CliHistoryEntry | null>,
  ) {}

  /** Those of these folders that are not in `listed`. Asks only the CLIs that are `working`. */
  async missing(listed: Key[], folders: string[], working: ProviderId[]): Promise<CliHistoryEntry[]> {
    const present = new Set(listed.map(keyOf));
    const wanted = this.pinned().filter((pin) => working.includes(pin.provider) && !present.has(keyOf(pin)));
    const found = await Promise.all(
      wanted.map((pin) => {
        const entry = this.known.get(keyOf(pin)) ?? this.find(pin).catch(() => null);
        this.known.set(keyOf(pin), entry);
        return entry;
      }),
    );
    const here = new Set(folders.map(samePlace));
    return found.filter((entry) => entry !== null).filter(({ cwd }) => here.has(samePlace(cwd)));
  }
}
