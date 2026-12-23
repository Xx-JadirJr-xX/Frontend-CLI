import { useEffect, useState, type FormEvent } from 'react';
import type { SessionSnapshot } from '@platform/shared/session';
import { useApp } from '../store';
import { errorText } from '@platform/renderer/ui/format';

interface Props {
  session: SessionSnapshot;
  /** Changes since the last commit. */
  dirty: boolean;
  /** Changes with every new reading of the folder. */
  version: number;
  onChanged: () => void;
}

/** Commit and, for a conversation with its own copy, bringing the work back to the project. */
export function GitActions({ session, dirty, version, onChanged }: Props) {
  const { id, cwd, worktree, running } = session;
  const removeWorktree = useApp((state) => state.removeWorktree);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState(0);
  /** The ignored files that would go too, once the user asks to remove the copy. */
  const [confirming, setConfirming] = useState<string[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  useEffect(() => {
    let current = true;
    if (worktree) {
      window.app.countPendingCommits(id).then(
        (count) => current && setPending(count),
        () => {},
      );
    }
    return () => {
      current = false;
    };
  }, [id, worktree, version]);

  const run = async (action: () => Promise<string | null>) => {
    setBusy(true);
    setError(null);
    setDone(null);
    try {
      setDone(await action());
      onChanged();
      useApp.getState().repositoryChanged();
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy(false);
    }
  };
  const commit = (event: FormEvent) => {
    event.preventDefault();
    if (!message.trim()) return;
    void run(async () => {
      await window.app.commitChanges(cwd, message);
      setMessage('');
      return 'Commit feito.';
    });
  };

  if (!dirty && !worktree) return null;
  return (
    <div className="git-actions">
      {dirty && (
        <form onSubmit={commit}>
          <input className="field" aria-label="Mensagem do commit" placeholder="Mensagem do commit" value={message} onChange={(event) => setMessage(event.target.value)} />
          <button className="button" data-kind="primary" disabled={busy || running || !message.trim()} title={running ? 'O agente ainda está trabalhando' : undefined}>
            Fazer commit
          </button>
        </form>
      )}
      {worktree && (
        <div className="git-worktree">
          <p className="muted">
            Cópia própria, na branch <code>{worktree.branch}</code>
          </p>
          {worktree.base && pending > 0 && (
            <button
              className="button"
              disabled={busy || running || dirty}
              title={dirty ? 'Faça o commit antes de integrar' : undefined}
              onClick={() => void run(async () => (await window.app.mergeWorktree(id), `Integrado em ${worktree.base}.`))}
            >
              Integrar {pending === 1 ? '1 commit' : `${pending} commits`} em {worktree.base}
            </button>
          )}
          {confirming ? (
            <>
              <span>
                Fecha a conversa e apaga a cópia
                {confirming.length > 0 && (
                  <>
                    , inclusive arquivos que o Git ignora: <code>{confirming.slice(0, 8).join(', ')}</code>
                    {confirming.length > 8 && ` e mais ${confirming.length - 8}`}
                  </>
                )}
                .
              </span>
              <button
                className="button"
                data-kind="danger"
                disabled={busy}
                onClick={() => void run(async () => (await removeWorktree(id), null))}
              >
                Remover cópia
              </button>
              <button className="button" onClick={() => setConfirming(null)}>
                Cancelar
              </button>
            </>
          ) : (
            <button className="button" disabled={busy || running} onClick={() => void run(async () => (setConfirming(await window.app.listIgnored(id)), null))}>
              Remover cópia…
            </button>
          )}
        </div>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {done && <p role="status">{done}</p>}
    </div>
  );
}
