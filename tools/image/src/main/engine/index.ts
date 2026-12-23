import type { Reply, Request, TaskName, Tasks } from './tasks';

/** The part of a process that is used here. */
export interface EngineProcess {
  postMessage(message: Request): void;
  onMessage(listener: (reply: Reply) => void): void;
  onExit(listener: () => void): void;
  kill(): void;
}

/** The process ended while it worked. Another file may be to blame, if there was more than one. */
export class EngineStopped extends Error {
  constructor() {
    super('Esta imagem fez o leitor parar.');
  }
}

/** Longer than the largest picture takes on a slow computer. */
const PATIENCE = 300_000;

interface Waiting {
  resolve: (result: unknown) => void;
  reject: (error: Error) => void;
  timer: NodeJS.Timeout;
}

/** Talks to the process of the engine, and starts another one when a file brings it down. */
export class Engine {
  private current: EngineProcess | null = null;
  private readonly waiting = new Map<number, Waiting>();
  private last = 0;
  private closed = false;

  constructor(
    private readonly start: () => EngineProcess,
    private readonly patience = PATIENCE,
  ) {}

  run<T extends TaskName>(task: T, ...args: Parameters<Tasks[T]>): ReturnType<Tasks[T]> {
    return new Promise<unknown>((resolve, reject) => {
      if (this.closed) return reject(new EngineStopped());
      const id = ++this.last;
      const timer = setTimeout(() => {
        // It does not answer to anything else: only ending the process stops it.
        this.waiting.delete(id);
        reject(new Error('A imagem demorou demais para ser processada.'));
        this.current?.kill();
      }, this.patience);
      this.waiting.set(id, { resolve, reject, timer });
      this.process().postMessage({ id, task, args });
    }) as ReturnType<Tasks[T]>;
  }

  dispose(): void {
    this.closed = true;
    this.current?.kill();
    this.failAll();
  }

  private process(): EngineProcess {
    if (this.current) return this.current;
    const started = this.start();
    this.current = started;
    started.onMessage((reply) => {
      const task = this.waiting.get(reply.id);
      if (!task) return;
      this.waiting.delete(reply.id);
      clearTimeout(task.timer);
      if ('error' in reply) task.reject(new Error(reply.error));
      else task.resolve(reply.result);
    });
    started.onExit(() => {
      if (this.current !== started) return;
      this.current = null;
      this.failAll();
    });
    return started;
  }

  private failAll(): void {
    const tasks = [...this.waiting.values()];
    this.waiting.clear();
    for (const { reject, timer } of tasks) {
      clearTimeout(timer);
      reject(new EngineStopped());
    }
  }
}
