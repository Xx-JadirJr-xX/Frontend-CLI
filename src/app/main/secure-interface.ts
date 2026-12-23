import { isAbsolute, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { session } from 'electron';

/** Whether a `file:` address is one of the files the interface is made of. */
export function isInterfaceFile(url: string, folder: string): boolean {
  try {
    const route = relative(folder, fileURLToPath(url));
    return route !== '' && !isAbsolute(route) && route.split(sep)[0] !== '..';
  } catch {
    return false;
  }
}

/** The interface comes from `file:`, which would let it read the whole disk. It gets only its own files. */
export function secureInterface(folder: string): void {
  session.defaultSession.webRequest.onBeforeRequest({ urls: ['file://*'] }, ({ url }, answer) => answer({ cancel: !isInterfaceFile(url, folder) }));
}
