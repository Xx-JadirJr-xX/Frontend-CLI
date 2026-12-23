import { hasCredentials } from '@tool/shared/address';

/** The address someone typed, completed. null when it is not one, or when it brings a password, which would be written to the disk. */
export function toUrl(typed: string): string | null {
  const text = typed.trim();
  if (!text || /\s/.test(text)) return null;
  // `localhost:3000` looks like an address with a scheme called localhost.
  const isLocal = /^(localhost|127\.|\[::1\]|192\.168\.|10\.)/i.test(text);
  const full = /^https?:\/\//i.test(text) ? text : /^[a-z][a-z\d+.-]*:(?!\d)/i.test(text) ? null : `${isLocal ? 'http' : 'https'}://${text}`;
  try {
    return full && !hasCredentials(full) ? new URL(full).href : null;
  } catch {
    return null;
  }
}
