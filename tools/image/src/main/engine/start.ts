import { utilityProcess } from 'electron';
import path from './process?modulePath';
import type { EngineProcess } from './index';
import type { Reply } from './tasks';

export function startEngine(): EngineProcess {
  const child = utilityProcess.fork(path, [], { serviceName: 'Imagem: motor', stdio: 'inherit' });
  return {
    postMessage: (message) => child.postMessage(message),
    onMessage: (listener) => child.on('message', (reply: Reply) => listener(reply)),
    onExit: (listener) => child.on('exit', () => listener()),
    kill: () => child.kill(),
  };
}
