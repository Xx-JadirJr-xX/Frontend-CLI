/** Keeps the cookies and storage of the previewed sites away from the app's own. */
export const PREVIEW_PARTITION = 'persist:preview';

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]', '0.0.0.0']);

/** Addresses of development servers in what a program printed, without the colours around them. */
export function findLocalUrls(output: string): string[] {
  // eslint-disable-next-line no-control-regex
  const plain = output.replace(/\u001b\[[0-9;?]*[A-Za-z]/g, '');
  const candidates = plain.match(/https?:\/\/[^\s"'`<>)]+/g) ?? [];
  return [
    ...new Set(
      candidates.flatMap((candidate) => {
        try {
          const url = new URL(candidate.replace(/[.,;:]+$/, ''));
          if (!LOCAL_HOSTS.has(url.hostname)) return [];
          // Listening everywhere is written as an address nobody can visit.
          if (url.hostname === '0.0.0.0') url.hostname = 'localhost';
          return [url.href.replace(/\/$/, '')];
        } catch {
          return [];
        }
      }),
    ),
  ];
}

/** What the user typed as an address. null when it is not one the preview opens. */
export function toUrl(typed: string): string | null {
  const text = typed.trim();
  if (!text) return null;
  const local = /^(?:\d{2,5}|:\d{2,5})$/.exec(text);
  const full = local ? `http://localhost:${text.replace(':', '')}` : /^[a-z][a-z\d+.-]*:\/\//i.test(text) ? text : `${/^(?:localhost|127\.|\[::1\]|192\.168\.|10\.)/.test(text) ? 'http' : 'https'}://${text}`;
  try {
    const url = new URL(full);
    return ['http:', 'https:'].includes(url.protocol) ? url.href : null;
  } catch {
    return null;
  }
}
