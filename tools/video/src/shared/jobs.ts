export type JobState = 'waiting' | 'running' | 'done' | 'failed' | 'cancelled';

export interface Job {
  id: string;
  kind: 'convert' | 'export';
  name: string;
  /** What it is being turned into, such as "MP4, até 720p". */
  detail: string;
  state: JobState;
  /** From 0 to 1. */
  progress: number;
  /** Seconds left. null while it is not known. */
  remaining: number | null;
  /** Something the user should know, even when all went well. */
  note: string | null;
  error: string | null;
  /** The name of the finished file, and its bytes. */
  output: { name: string; folder: string; size: number } | null;
}

export interface Queue {
  paused: boolean;
  jobs: Job[];
}

export type JobsEvent = { type: 'video:jobs'; queue: Queue };

export const isOver = ({ state }: Pick<Job, 'state'>): boolean => state === 'done' || state === 'failed' || state === 'cancelled';
export const pendingOf = ({ jobs }: Queue): Job[] => jobs.filter((job) => !isOver(job));
