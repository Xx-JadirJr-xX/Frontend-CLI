import { PROVIDERS } from '@platform/shared/provider';
import type { SessionSnapshot, SessionStatus } from '@platform/shared/session';

/** What to tell the user about a change of state, or null when it is not worth interrupting. */
export function notice(
  { provider, title }: Pick<SessionSnapshot, 'provider' | 'title'>,
  before: SessionStatus,
  after: SessionStatus,
): { title: string; body: string } | null {
  const name = PROVIDERS[provider].name;
  if (after === 'waiting') return { title: `${name} precisa de você`, body: title };
  if (after === 'idle' && before !== 'closed') return { title: `${name} terminou`, body: title };
  if (after === 'closed') return { title: `${name} parou de responder`, body: title };
  return null;
}
