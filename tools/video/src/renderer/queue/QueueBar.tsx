import { pendingOf } from '@tool/shared/jobs';
import { show, useVideo } from '../state';
import { PauseButton, stateText } from './JobList';

/** What is being made, for whoever is in the editor. */
export function QueueBar() {
  const queue = useVideo((state) => state.queue);
  const pending = pendingOf(queue);
  const job = pending[0] ?? queue.jobs.at(-1);
  if (!job) return null;
  return (
    <footer className="queue-bar">
      <span className="queue-bar-text" role="status">
        <b>{job.name}</b> <span className={job.state === 'failed' ? 'error' : 'muted'}>{stateText(job, queue.paused)}</span>
      </span>
      {job.state === 'running' && <progress value={job.progress} aria-label="Progresso" />}
      {pending.length > 1 && <span className="muted">e mais {pending.length - 1}</span>}
      {pending.length > 0 && <PauseButton />}
      <button className="button" onClick={() => show('convert')}>
        Ver a fila
      </button>
    </footer>
  );
}
