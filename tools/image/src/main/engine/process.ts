// The engine: a process of its own, because the files come from anywhere and are opened by code in C.
import { friendlyError } from './errors';
import { TASKS, type Reply, type Request } from './tasks';

const port = process.parentPort;

/** On Linux the pixels come in the memory of WebAssembly, which threads share and another process cannot receive. */
function portable(value: unknown): unknown {
  if (value instanceof Uint8Array) return value.buffer instanceof SharedArrayBuffer ? new Uint8Array(value) : value;
  if (value === null || typeof value !== 'object' || Object.getPrototypeOf(value) !== Object.prototype) return value;
  return Object.fromEntries(Object.entries(value).map(([key, inner]) => [key, portable(inner)]));
}

port.on('message', ({ data }: { data: Request }) => {
  const task = TASKS[data.task] as (...args: unknown[]) => Promise<unknown>;
  const reply = (answer: Reply) => port.postMessage(answer);
  void task(...data.args).then(
    (result) => reply({ id: data.id, result: portable(result) }),
    (error: unknown) => {
      console.error(`${data.task}:`, error);
      reply({ id: data.id, error: friendlyError(error) });
    },
  );
});
