import type { Job, JobKind, JobReport, ToolEvent } from '@tool/shared/suite';

interface Running extends Job {
  control: AbortController;
  done: Promise<void>;
}

/** What a job that ended well has to say, or null. */
type Work = (tools: { signal: AbortSignal; say: (text: string) => void }) => Promise<JobReport | null>;

const STOPPED = new Error('Interrompido.');

/** What is under way, one for each suite, so two never change the same scenarios. */
export class Jobs {
  private readonly running = new Map<number, Running>();
  /** Kept until the next job, for a page that was not looking when it ended. */
  private readonly reports = new Map<number, JobReport>();

  constructor(
    private readonly broadcast: (event: ToolEvent) => void,
    /** Turns an error into what the user sees. */
    private readonly explain: (error: unknown) => JobReport,
  ) {}

  /** Fails when the suite is busy. */
  start(suite: number, kind: JobKind, text: string, work: Work): void {
    this.requireIdle(suite);
    const control = new AbortController();
    this.reports.delete(suite);
    const job: Running = { suite, kind, startedAt: Date.now(), text, control, done: Promise.resolve() };
    this.running.set(suite, job);
    const say = (next: string) => {
      if (job.text === next || this.running.get(suite) !== job) return;
      job.text = next;
      this.tell(suite);
    };
    this.tell(suite);
    // A failure is told to the user, and never stops the program.
    job.done = work({ signal: control.signal, say })
      .catch((error: unknown) => (control.signal.aborted ? { tone: 'info' as const, text: STOPPED.message, answer: null } : this.explain(error)))
      .then((report) => {
        this.running.delete(suite);
        if (report) this.reports.set(suite, report);
        this.tell(suite);
      });
  }

  requireIdle(suite: number): void {
    if (this.running.has(suite)) throw new Error('Espere o que está em andamento neste conjunto terminar, ou pare.');
  }

  async stop(suite: number): Promise<void> {
    const job = this.running.get(suite);
    job?.control.abort(STOPPED);
    await job?.done;
  }

  async stopAll(): Promise<void> {
    await Promise.all([...this.running.keys()].map((suite) => this.stop(suite)));
  }

  /** For a suite that is gone. */
  forget(suite: number): void {
    this.reports.delete(suite);
  }

  state(): { jobs: Job[]; reports: { suite: number; report: JobReport }[] } {
    return { jobs: [...this.running.values()].map(visible), reports: [...this.reports].map(([suite, report]) => ({ suite, report })) };
  }

  private tell(suite: number): void {
    const job = this.running.get(suite);
    this.broadcast({ type: 'test-generator:job', suite, job: job ? visible(job) : null, report: this.reports.get(suite) ?? null });
  }
}

const visible = ({ suite, kind, startedAt, text }: Running): Job => ({ suite, kind, startedAt, text });
