import { createRequire } from 'node:module';
import { utilityProcess } from 'electron';
import path from './process?modulePath';
import type { EngineProcess } from './index';
import type { Reply } from './tasks';

/**
 * Electron brings the GLib of the system into every process on Linux, and sharp has one of its own
 * inside. Mixing them ends the process at the first picture. This one opens no windows, so the one
 * of sharp can be there before, and serve for everything.
 */
function environment(): NodeJS.ProcessEnv {
  if (process.platform !== 'linux') return process.env;
  return { ...process.env, LD_PRELOAD: createRequire(__filename).resolve('@img/sharp-libvips-linux-x64/binary') };
}

export function startEngine(): EngineProcess {
  const child = utilityProcess.fork(path, [], { serviceName: 'Imagem: motor', stdio: 'inherit', env: environment() });
  return {
    postMessage: (message) => child.postMessage(message),
    onMessage: (listener) => child.on('message', (reply: Reply) => listener(reply)),
    onExit: (listener) => child.on('exit', () => listener()),
    kill: () => child.kill(),
  };
}
