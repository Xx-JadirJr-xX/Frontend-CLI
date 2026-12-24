// The engine: a process of its own, because the files come from anywhere and are opened by code in C.
import { constants } from 'node:os';
import { friendlyError } from './errors';
import type { Reply, Request } from './tasks';

if (process.platform === 'linux') {
  // Electron brings the GLib of the system into every process, and sharp has one of its own inside. Mixing
  // them ends the process at the first picture, so what sharp loads has to look for names in itself first.
  const load = process.dlopen.bind(process);
  process.dlopen = (module, file, flags = constants.dlopen.RTLD_LAZY) => load(module, file, flags | constants.dlopen.RTLD_DEEPBIND);
}
// Only now, because it loads sharp.
const tasks = import('./tasks').then(({ TASKS }) => TASKS);

const port = process.parentPort;

port.on('message', ({ data }: { data: Request }) => {
  const reply = (answer: Reply) => port.postMessage(answer);
  const run = async () => ((await tasks)[data.task] as (...args: unknown[]) => Promise<unknown>)(...data.args);
  void run().then(
    (result) => reply({ id: data.id, result }),
    (error: unknown) => {
      console.error(`${data.task}:`, error);
      reply({ id: data.id, error: friendlyError(error) });
    },
  );
});
