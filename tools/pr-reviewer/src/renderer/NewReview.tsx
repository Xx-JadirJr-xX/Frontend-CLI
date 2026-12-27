import { errorText } from '@platform/renderer/ui/format';
import { parsePull, type OpenPull } from '@platform/shared/pull';
import { Folder, GitPullRequest } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { OptionsForm, useCanStart } from './options';
import { changeDraft, goHome, startReview, useReviews } from './store';

const SOURCES = [
  { id: 'github', label: 'GitHub', hint: 'O endereço da PR', Icon: GitPullRequest },
  { id: 'folder', label: 'Pasta', hint: 'Dois branches do Git', Icon: Folder },
] as const;
/** `owner/name`, alone or in an address of GitHub. */
const repositoryIn = (text: string) => /^(?:https?:\/\/)?(?:www\.)?(?:github\.com\/)?([\w-][\w.-]*\/[\w-][\w.-]*?)(?:\.git|\/pulls)?\/?$/.exec(text.trim())?.[1] ?? null;

export function NewReview() {
  const { from, address, choice, base, head } = useReviews((state) => state.draft);
  const canStart = useCanStart();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [pulls, setPulls] = useState<{ repo: string; list: OpenPull[] } | null>(null);

  const attemptTo = async (work: () => Promise<void>) => {
    setError(null);
    setBusy(true);
    await work().catch((reason: unknown) => setError(errorText(reason)));
    setBusy(false);
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (from === 'folder') {
      if (!choice) return setError('Escolha a pasta do repositório.');
      if (!(base.trim() && head.trim())) return setError('Escreva os dois branches.');
      return void attemptTo(() => startReview({ choice: choice.id, base, head }));
    }
    if (parsePull(address)) return void attemptTo(() => startReview({ address: address.trim() }));
    const repo = repositoryIn(address);
    if (!repo) return setError('Escreva o endereço da PR no GitHub, ou dono/repositório para ver as que estão abertas.');
    void attemptTo(async () => setPulls({ repo, list: await window.app.listPulls(repo) }));
  };
  const listing = from === 'github' && !parsePull(address) && repositoryIn(address) !== null;
  return (
    <main className="page new-review">
      <h1>Nova revisão</h1>
      <form onSubmit={submit}>
        <fieldset>
          <legend>Mudança</legend>
          <div className="source-options">
            {SOURCES.map(({ id, label, hint, Icon }) => (
              <label key={id}>
                <input type="radio" name="from" checked={from === id} onChange={() => changeDraft({ from: id })} />
                <Icon size={18} aria-hidden />
                <span>
                  {label}
                  <small>{hint}</small>
                </span>
              </label>
            ))}
          </div>
          {from === 'github' ? (
            <>
              <input className="field" aria-label="Endereço da PR ou repositório" placeholder="https://github.com/dono/repositorio/pull/123, ou dono/repositorio" spellCheck={false} value={address} onChange={(event) => changeDraft({ address: event.target.value })} />
              {pulls && repositoryIn(address) === pulls.repo && (
                <ul className="review-list" aria-label="PRs abertas">
                  {pulls.list.map(({ number, title, branch, additions, deletions }) => (
                    <li key={number}>
                      <button type="button" onClick={() => changeDraft({ address: `${pulls.repo}#${number}` })}>
                        <strong>
                          #{number} {title}
                        </strong>
                        <span className="muted">
                          {branch}, +{additions} −{deletions}
                        </span>
                      </button>
                    </li>
                  ))}
                  {!pulls.list.length && <li className="muted none">Nenhuma PR aberta neste repositório.</li>}
                </ul>
              )}
            </>
          ) : (
            <>
              <div className="inline-form">
                <button
                  type="button"
                  className="button"
                  onClick={() =>
                    void attemptTo(async () => {
                      const next = await window.app.chooseRepository();
                      if (next) changeDraft({ choice: next });
                    })
                  }
                >
                  {choice ? 'Trocar' : 'Escolher pasta'}
                </button>
                <span className={choice ? undefined : 'muted'}>{choice?.name ?? 'Nada escolhido'}</span>
              </div>
              <div className="inline-form">
                <input className="field" aria-label="Branch com a mudança" placeholder="Branch com a mudança" spellCheck={false} value={head} onChange={(event) => changeDraft({ head: event.target.value })} />
                <span className="muted">para</span>
                <input className="field" aria-label="Branch de destino" placeholder="main" spellCheck={false} value={base} onChange={(event) => changeDraft({ base: event.target.value })} />
              </div>
            </>
          )}
        </fieldset>
        <OptionsForm />
        <p className="muted">O código da PR vai para as IAs escolhidas e, se o app for testado, as imagens dele também. A sua pasta de trabalho não muda.</p>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <div className="form-actions">
          <button className="button" data-kind="primary" disabled={busy || (!listing && !canStart)}>
            {listing ? 'Ver as PRs abertas' : 'Revisar'}
          </button>
          <button type="button" className="button" disabled={busy} onClick={goHome}>
            Cancelar
          </button>
        </div>
      </form>
    </main>
  );
}
