import type { Reply, Request, TaskName, Tasks } from './tasks';

/** The part of a process that is used here. */
export interface EngineProcess {
  postMessage(message: Request): void;
  onMessage(listener: (reply: Reply) => void): void;
  onExit(listener: () => void): void;
  kill(): void;
}

/** This one was alone in the process when it ended, so it is the one to blame. */
export class EngineStopped extends Error {
  constructor() {
    super('Esta imagem fez o leitor parar.');
  }
}

/** Longer than the largest picture takes on a slow computer. */
const PATIENCE = 300_000;

interface Job {
  request: Request;
  resolve: (result: unknown) => void;
  reject: (error: Error) => void;
  timer?: NodeJS.Timeout;
}

/**
 * Talks to the process of the engine, and starts another one when a file brings it down. There is no
 * way to know which of the files that were open did it. So they all go again, one at a time and with
 * nothing else open, and only the one that brings it down again fails.
 */
export class Engine {
  private current: EngineProcess | null = null;
  private readonly running = new Map<number, Job>();
  /** Were open when the process ended. */
  private suspects: Job[] = [];
  /** Came while the suspects were being tried. */
  private later: Job[] = [];
  /** The suspect that is alone in the process now. */
  private alone: Job | null = null;
  private last = 0;
  private closed = false;

  constructor(
    private readonly start: () => EngineProcess,
    private readonly patience = PATIENCE,
  ) {}

  run<T extends TaskName>(task: T, ...args: Parameters<Tasks[T]>): ReturnType<Tasks[T]> {
    return new Promise<unknown>((resolve, reject) => {
      if (this.closed) return reject(new EngineStopped());
      this.later.push({ request: { id: ++this.last, task, args }, resolve, reject });
      this.advance();
    }) as ReturnType<Tasks[T]>;
  }

  dispose(): void {
    this.closed = true;
    this.current?.kill();
    const jobs = [...this.running.values(), ...this.suspects, ...this.later];
    this.running.clear();
    this.suspects = [];
    this.later = [];
    for (const job of jobs) {
      clearTimeout(job.timer);
      job.reject(new EngineStopped());
    }
  }

  /** Sends what can go now. */
  private advance(): void {
    if (this.alone) return;
    const suspect = this.suspects.shift();
    if (suspect) {
      this.alone = suspect;
      return this.send(suspect);
    }
    for (const job of this.later.splice(0)) this.send(job);
  }

  private send(job: Job): void {
    const { id } = job.request;
    job.timer = setTimeout(() => {
      this.finish(id, () => job.reject(new Error('A imagem demorou demais para ser processada.')));
      // It does not answer to anything else: only ending the process stops it.
      this.end();
    }, this.patience);
    this.running.set(id, job);
    this.process().postMessage(job.request);
  }

  private finish(id: number, settle: (job: Job) => void): void {
    const job = this.running.get(id);
    if (!job) return;
    this.running.delete(id);
    clearTimeout(job.timer);
    if (this.alone === job) this.alone = null;
    settle(job);
  }

  private process(): EngineProcess {
    if (this.current) return this.current;
    const started = this.start();
    this.current = started;
    started.onMessage((reply) => {
      this.finish(reply.id, (job) => ('error' in reply ? job.reject(new Error(reply.error)) : job.resolve(reply.result)));
      this.advance();
    });
    started.onExit(() => {
      if (this.current === started) this.lost();
    });
    return started;
  }

  private end(): void {
    const process = this.current;
    // Before its end is announced, which would come too late for what is asked meanwhile.
    this.lost();
    process?.kill();
  }

  /** The process is gone, with everything that was open in it. */
  private lost(): void {
    this.current = null;
    if (this.closed) return;
    if (this.alone) this.finish(this.alone.request.id, (job) => job.reject(new EngineStopped()));
    for (const job of this.running.values()) {
      clearTimeout(job.timer);
      this.suspects.push(job);
    }
    this.running.clear();
    this.advance();
  }
}
