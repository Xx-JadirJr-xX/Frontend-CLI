// The engine: a process of its own, because the files come from anywhere and are opened by code in C.
import { friendlyError } from './errors';
import { TASKS, type Reply, type Request } from './tasks';

const port = process.parentPort;

port.on('message', ({ data }: { data: Request }) => {
  const task = TASKS[data.task] as (...args: unknown[]) => Promise<unknown>;
  const reply = (answer: Reply) => port.postMessage(answer);
  void task(...data.args).then(
    (result) => reply({ id: data.id, result }),
    (error: unknown) => {
      console.error(`${data.task}:`, error);
      reply({ id: data.id, error: friendlyError(error) });
    },
  );
});
