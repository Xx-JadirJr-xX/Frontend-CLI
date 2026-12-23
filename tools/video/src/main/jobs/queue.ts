import { randomUUID } from 'node:crypto';
import { basename, dirname } from 'node:path';
import { isOver, type Job, type Queue } from '@tool/shared/jobs';
import { explain } from '../ffmpeg/errors';
import { Gate } from '../ffmpeg/run';

export interface JobContext {
  signal: AbortSignal;
  gate: Gate;
  /** From 0 to 1. */
  progress(done: number): void;
  note(text: string | null): void;
}

export interface JobSpec extends Pick<Job, 'kind' | 'name' | 'detail'> {
  /** Resolves to the finished file. */
  run(context: JobContext): Promise<{ file: string; size: number }>;
}

interface Entry {
  job: Job;
  spec: JobSpec;
  file: string | null;
  abort: AbortController | null;
}

/** Before this many seconds a guess of what is left says little. */
const WARM_UP = 1.5;

/** One at a time, because FFmpeg already uses the whole processor for each. */
export class JobQueue {
  private entries: Entry[] = [];
  private readonly gate = new Gate();
  private working: Promise<void> | null = null;
  private stopped = false;

  constructor(private readonly onChange: (queue: Queue) => void) {}

  get(): Queue {
    return { paused: this.gate.closed, jobs: this.entries.map(({ job }) => ({ ...job })) };
  }

  /** How many are not over. */
  get pending(): number {
    return this.entries.filter(({ job }) => !isOver(job)).length;
  }

  fileOf(id: string): string | null {
    return this.find(id).file;
  }

  add(specs: JobSpec[]): void {
    for (const spec of specs) {
      const { kind, name, detail } = spec;
      this.entries.push({ job: { id: randomUUID(), kind, name, detail, state: 'waiting', progress: 0, remaining: null, note: null, error: null, output: null }, spec, file: null, abort: null });
    }
    this.changed();
    this.work();
  }

  pause(): void {
    this.gate.close();
    this.changed();
  }

  resume(): void {
    this.gate.open();
    this.changed();
    this.work();
  }

  cancel(id: string): void {
    const entry = this.find(id);
    if (isOver(entry.job)) return;
    if (entry.abort) entry.abort.abort(new Error('Cancelado.'));
    else entry.job.state = 'cancelled';
    this.changed();
  }

  retry(id: string): void {
    const { job } = this.find(id);
    if (job.state !== 'failed' && job.state !== 'cancelled') return;
    Object.assign(job, { state: 'waiting', progress: 0, remaining: null, note: null, error: null });
    this.changed();
    this.work();
  }

  clear(): void {
    this.entries = this.entries.filter(({ job }) => !isOver(job));
    this.changed();
  }

  /** Cancels everything and waits for what was being written to be gone. */
  async stop(): Promise<void> {
    this.stopped = true;
    for (const { abort, job } of this.entries) {
      if (abort) abort.abort(new Error('Cancelado.'));
      else if (!isOver(job)) job.state = 'cancelled';
    }
    this.gate.open();
    await this.working;
  }

  private find(id: string): Entry {
    const entry = this.entries.find(({ job }) => job.id === id);
    if (!entry) throw new Error('Este trabalho não está mais na fila.');
    return entry;
  }

  private changed(): void {
    this.onChange(this.get());
  }

  private work(): void {
    this.working ??= this.loop().finally(() => (this.working = null));
  }

  private async loop(): Promise<void> {
    for (;;) {
      // Nothing starts while it is paused, and `resume` calls again.
      const entry = this.stopped || this.gate.closed ? undefined : this.entries.find(({ job }) => job.state === 'waiting');
      if (!entry) return;
      await this.runOne(entry);
    }
  }

  private async runOne(entry: Entry): Promise<void> {
    const { job, spec } = entry;
    const abort = (entry.abort = new AbortController());
    job.state = 'running';
    this.changed();
    const clock = new Clock(this.gate);
    let told = 0;
    try {
      const { file, size } = await spec.run({
        signal: abort.signal,
        gate: this.gate,
        note: (text) => {
          job.note = text;
          this.changed();
        },
        progress: (done) => {
          // Goes back when a job starts again in another way.
          if (done < job.progress - 0.01) clock.restart();
          job.progress = Math.min(1, Math.max(0, done));
          job.remaining = clock.remaining(job.progress);
          if (Date.now() - told < 250) return;
          told = Date.now();
          this.changed();
        },
      });
      entry.file = file;
      Object.assign(job, { state: 'done', progress: 1, output: { name: basename(file), folder: dirname(file), size } });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (abort.signal.aborted) Object.assign(job, { state: 'cancelled', note: null });
      else Object.assign(job, { state: 'failed', error: explain(message) ?? message });
    } finally {
      clock.stop();
      entry.abort = null;
      job.remaining = null;
      this.changed();
    }
  }
}

/** Counts only the time in which work was done. */
class Clock {
  private worked = 0;
  private last = performance.now();
  private readonly timer: NodeJS.Timeout;

  constructor(private readonly gate: Gate) {
    this.timer = setInterval(() => this.tick(), 100);
  }

  restart(): void {
    this.worked = 0;
    this.last = performance.now();
  }

  stop(): void {
    clearInterval(this.timer);
  }

  remaining(done: number): number | null {
    this.tick();
    return done > 0.01 && this.worked > WARM_UP ? (this.worked * (1 - done)) / done : null;
  }

  private tick(): void {
    const now = performance.now();
    if (!this.gate.closed) this.worked += (now - this.last) / 1000;
    this.last = now;
  }
}
