import { session, type Session } from 'electron';

/** Nothing from outside gets a permission or leaves a file on the computer. */
function harden(found: Session): Session {
  found.setPermissionRequestHandler((_contents, _permission, allow) => allow(false));
  found.setPermissionCheckHandler(() => false);
  found.setDevicePermissionHandler(() => false);
  found.on('will-download', (event) => event.preventDefault());
  return found;
}

const hardened = new Map<string, Session>();
function sessionOf(partition: string): Session {
  const known = hardened.get(partition);
  if (known) return known;
  const made = harden(session.fromPartition(partition));
  hardened.set(partition, made);
  return made;
}

/** In memory: a prototype has nothing to remember, and always starts the same. */
let prototypes = 0;
export const prototypeSession = () => harden(session.fromPartition(`prototype-${++prototypes}`));

const SITE_SCHEMES = new Set(['http:', 'https:', 'ws:', 'wss:', 'data:', 'blob:', 'about:']);

export const isSite = (url: string) => /^https?:\/\//i.test(url) && URL.canParse(url);

/** The one of the application under review. It is kept, so the user signs in only once. The tool never reads it. */
export function siteSession(projectId: string): Session {
  const isNew = !hardened.has(`persist:site-${projectId}`);
  const site = sessionOf(`persist:site-${projectId}`);
  if (isNew) site.webRequest.onBeforeRequest(({ url }, answer) => answer({ cancel: !SITE_SCHEMES.has(url.slice(0, url.indexOf(':') + 1).toLowerCase()) }));
  return site;
}

export async function forgetSite(projectId: string): Promise<void> {
  const site = siteSession(projectId);
  await site.clearStorageData();
  await site.clearCache();
}
