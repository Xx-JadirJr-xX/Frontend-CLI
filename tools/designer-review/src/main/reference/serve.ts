import { readFile } from 'node:fs/promises';
import { extname, join, resolve, sep } from 'node:path';
import type { Session } from 'electron';
import { isKept, isSafePath, TYPES } from './files';
import support from './support.js?raw';

/** The address of the prototype. It is not `file:`, so there is no address that leads to the rest of the disk. */
export const SCHEME = 'prototype';
const ORIGIN = `${SCHEME}://reference/`;

/** The only network the format of the canvas allows. */
const FONTS = new Set(['fonts.googleapis.com', 'fonts.gstatic.com']);

export const addressOf = (id: string) => (/^https?:/.test(id) ? id : ORIGIN + id.split('/').map(encodeURIComponent).join('/'));

/** The path of a file of the prototype, or null when the address is of something else. */
export function pathOf(url: string): string | null {
  if (!url.startsWith(ORIGIN)) return null;
  try {
    return decodeURIComponent(new URL(url).pathname.slice(1));
  } catch {
    return null;
  }
}

export interface Served {
  /** Addresses that were refused, and files that did not come with the prototype. */
  blocked: Set<string>;
  missing: Set<string>;
  stop(): void;
}

/**
 * Shows a prototype in a session of its own. The page gets the files in its folder and nothing else.
 * `ownSupport` leaves aside a `support.js` that came along and did not work.
 */
export function serve(session: Session, folder: string, { online, ownSupport }: { online: boolean; ownSupport: boolean }): Served {
  const root = resolve(folder);
  const served: Served = { blocked: new Set(), missing: new Set(), stop: () => session.protocol.unhandle(SCHEME) };
  session.protocol.handle(SCHEME, async ({ url }) => {
    const path = pathOf(url);
    const file = path === null ? root : resolve(root, path);
    if (path && isSafePath(path) && isKept(path) && file.startsWith(root + sep)) {
      const own = /(^|\/)support\.js$/.test(path);
      const data = own && ownSupport ? null : await readFile(join(file)).catch(() => null);
      const type = TYPES[extname(path).toLowerCase()];
      // An upload has no extension. The browser finds out what it is.
      if (data) return new Response(new Uint8Array(data), { headers: type ? { 'content-type': type } : {} });
      if (own) return new Response(support, { headers: { 'content-type': TYPES['.js']! } });
    }
    if (path && path !== 'favicon.ico') served.missing.add(path);
    return new Response('', { status: 404 });
  });
  session.webRequest.onBeforeRequest(({ url }, answer) => {
    const { protocol, hostname } = new URL(url);
    const allowed = protocol === `${SCHEME}:` || protocol === 'data:' || protocol === 'blob:' || url === 'about:blank' || url === 'about:srcdoc' || (/^(https?|wss?):$/.test(protocol) && (online || (protocol === 'https:' && FONTS.has(hostname))));
    if (!allowed) served.blocked.add(hostname || protocol);
    answer({ cancel: !allowed });
  });
  return served;
}
