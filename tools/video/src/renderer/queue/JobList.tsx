import { FolderOpen, Pause, Play, RotateCcw, X } from 'lucide-react';
import { attempt } from '@platform/renderer/notices';
import { isOver, pendingOf, type Job } from '@tool/shared/jobs';
import { formatRemaining, formatSize } from '../format';
import { useVideo } from '../state';

export function stateText({ state, progress, remaining, output, error }: Job, paused: boolean): string {
  if (state === 'waiting') return 'Na fila';
  if (state === 'cancelled') return 'Cancelado';
  if (state === 'failed') return error ?? 'Não deu certo';
  if (state === 'done') return `Pronto: ${output!.name}, ${formatSize(output!.size)}`;
  const percent = `${Math.floor(progress * 100)}%`;
  return paused ? `Pausado em ${percent}` : remaining === null ? percent : `${percent}, ${formatRemaining(remaining)}`;
}

export function PauseButton() {
  const paused = useVideo((state) => state.queue.paused);
  return (
    <button className="button" onClick={() => attempt(paused ? window.app.resumeQueue() : window.app.pauseQueue())}>
      {paused ? <Play size={15} aria-hidden /> : <Pause size={15} aria-hidden />}
      {paused ? 'Continuar' : 'Pausar'}
    </button>
  );
}

function Row({ job, paused }: { job: Job; paused: boolean }) {
  return (
    <li className="job" data-state={job.state}>
      <div className="job-text">
        <b>{job.name}</b> <span className="muted">{job.detail}</span>
        <p className={job.state === 'failed' ? 'error' : 'muted'}>{stateText(job, paused)}</p>
        {job.note && <p className="job-note">{job.note}</p>}
      </div>
      {!isOver(job) && (
        <button className="icon-button" aria-label={`Cancelar ${job.name}`} title="Cancelar" onClick={() => attempt(window.app.cancelJob(job.id))}>
          <X size={16} />
        </button>
      )}
      {(job.state === 'failed' || job.state === 'cancelled') && (
        <button className="icon-button" aria-label={`Tentar de novo ${job.name}`} title="Tentar de novo" onClick={() => attempt(window.app.retryJob(job.id))}>
          <RotateCcw size={15} />
        </button>
      )}
      {job.state === 'done' && (
        <button className="icon-button" aria-label={`Mostrar ${job.output!.name} na pasta`} title="Mostrar na pasta" onClick={() => attempt(window.app.showJob(job.id))}>
          <FolderOpen size={16} />
        </button>
      )}
      {job.state === 'running' && <progress value={job.progress} aria-label={`Progresso de ${job.name}`} />}
    </li>
  );
}

/** Everything that is being made and what is already done. */
export function JobList() {
  const queue = useVideo((state) => state.queue);
  if (!queue.jobs.length) return null;
  const pending = pendingOf(queue).length;
  return (
    <section className="jobs" aria-labelledby="jobs-title">
      <header>
        <h2 id="jobs-title">Fila</h2>
        {pending > 0 && <PauseButton />}
        {pending < queue.jobs.length && (
          <button className="button" onClick={() => attempt(window.app.clearJobs())}>
            Limpar os terminados
          </button>
        )}
      </header>
      <ul>
        {queue.jobs.map((job) => (
          <Row key={job.id} job={job} paused={queue.paused} />
        ))}
      </ul>
    </section>
  );
}
