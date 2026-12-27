import { errorText } from '@platform/renderer/ui/format';
import { Folder, GitPullRequest } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { parsePull } from '@platform/shared/pull';
import { changePullDraft, createPull, goHome, useReview } from '../store';
import { ProjectPicker } from './ProjectPicker';

const SOURCES = [
  { id: 'github', label: 'GitHub', hint: 'O endereço da PR', Icon: GitPullRequest },
  { id: 'folder', label: 'Pasta', hint: 'Dois branches do Git', Icon: Folder },
] as const;

export function NewPull() {
  const { from, address, choice, base, head, projectId } = useReview((state) => state.pullDraft);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const attemptTo = async (work: () => Promise<void>) => {
    setError(null);
    setBusy(true);
    await work().catch((reason: unknown) => setError(errorText(reason)));
    setBusy(false);
  };
  const create = (event: FormEvent) => {
    event.preventDefault();
    if (from === 'github' && !parsePull(address)) return setError('Escreva o endereço da PR no GitHub, ou dono/repositório#número.');
    if (from === 'folder' && !choice) return setError('Escolha a pasta do repositório.');
    if (from === 'folder' && !(base.trim() && head.trim())) return setError('Escreva os dois branches.');
    void attemptTo(() => createPull({ source: from === 'github' ? { address: address.trim() } : { choice: choice!.id, base, head }, projectId }));
  };
  return (
    <main className="page review-new">
      <h1>Revisar um pull request</h1>
      <form onSubmit={create}>
        <fieldset>
          <legend>Mudança</legend>
          <div className="source-options">
            {SOURCES.map(({ id, label, hint, Icon }) => (
              <label key={id}>
                <input type="radio" name="from" checked={from === id} onChange={() => changePullDraft({ from: id })} />
                <Icon size={18} aria-hidden />
                <span>
                  {label}
                  <small>{hint}</small>
                </span>
              </label>
            ))}
          </div>
          {from === 'github' ? (
            <input className="field" aria-label="Endereço da PR" placeholder="https://github.com/dono/repositorio/pull/123" spellCheck={false} value={address} onChange={(event) => changePullDraft({ address: event.target.value })} />
          ) : (
            <>
              <div className="chosen">
                <button type="button" className="button" onClick={() => void attemptTo(async () => {
                  const next = await window.app.chooseRepository();
                  if (next) changePullDraft({ choice: next });
                })}>
                  {choice ? 'Trocar' : 'Escolher pasta'}
                </button>
                <span className={choice ? undefined : 'muted'}>{choice?.name ?? 'Nada escolhido'}</span>
              </div>
              <div className="inline-form">
                <input className="field" aria-label="Branch com a mudança" placeholder="Branch com a mudança" spellCheck={false} value={head} onChange={(event) => changePullDraft({ head: event.target.value })} />
                <span className="muted">para</span>
                <input className="field" aria-label="Branch de destino" placeholder="main" spellCheck={false} value={base} onChange={(event) => changePullDraft({ base: event.target.value })} />
              </div>
            </>
          )}
        </fieldset>
        <fieldset>
          <legend>Visual</legend>
          <ProjectPicker value={projectId} onChange={(next) => changePullDraft({ projectId: next })} />
        </fieldset>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <div className="form-actions">
          <button className="button" data-kind="primary" disabled={busy}>
            Continuar
          </button>
          <button type="button" className="button" disabled={busy} onClick={goHome}>
            Cancelar
          </button>
        </div>
      </form>
    </main>
  );
}
