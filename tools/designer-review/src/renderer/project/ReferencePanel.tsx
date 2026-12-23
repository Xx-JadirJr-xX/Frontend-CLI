import { attempt, tell } from '@platform/renderer/notices';
import { ConfirmDialog } from '@platform/renderer/ui/ConfirmDialog';
import { errorText, formatAgo } from '@platform/renderer/ui/format';
import { RefreshCw } from 'lucide-react';
import { useState } from 'react';
import { REFERENCE_KINDS, type Project } from '@tool/shared/model';
import { isUntouched, screenFor } from '@tool/shared/screens';
import { changeScreens, openScreen, showProject, useReview } from '../store';
import { toUrl } from '../url';
import { BoardPicture } from './BoardPicture';

/** Where the two sides come from, and every board of the prototype. */
export function ReferencePanel({ project }: { project: Project }) {
  const { reference, target, screens } = project;
  const isBusy = useReview((state) => state.work !== null || state.recording !== null);
  const [name, setName] = useState(project.name);
  const [address, setAddress] = useState(target.url);
  const [another, setAnother] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [forgetting, setForgetting] = useState(false);
  /** Each time the boards may look different. */
  const [version, setVersion] = useState(0);

  const update = async (change: () => Promise<Project>) => {
    setError(null);
    try {
      showProject(await change());
      return true;
    } catch (reason) {
      setError(errorText(reason));
      return false;
    }
  };
  const saveAddress = () => {
    const url = toUrl(address);
    if (!url) return setError('Escreva um endereço, como localhost:3000, sem usuário e senha.');
    setAddress(url);
    if (url !== target.url) void update(() => window.app.updateProject(project.id, { target: url }));
  };
  const addScreen = (boardId: string) => {
    const board = reference.boards.find(({ id }) => id === boardId)!;
    const screen = screenFor(board, target.url);
    attempt(changeScreens((all) => [...all, screen]).then(() => openScreen(screen.id, 'steps')));
  };
  return (
    <main className="review-main reference-panel">
      <h1>Protótipo e aplicação</h1>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <section>
        <label className="form-row">
          Nome da revisão
          <input className="field" maxLength={200} value={name} onChange={(event) => setName(event.target.value)} onBlur={() => name.trim() && name !== project.name && void update(() => window.app.updateProject(project.id, { name: name.trim() }))} />
        </label>
        <label className="form-row">
          Endereço da aplicação
          <input className="field" spellCheck={false} value={address} onChange={(event) => setAddress(event.target.value)} onBlur={saveAddress} />
        </label>
        <p className="hint">Telas que começam no endereço antigo passam para o novo.</p>
        <button className="button" disabled={isBusy} onClick={() => setForgetting(true)}>
          Esquecer a sessão da aplicação
        </button>
      </section>
      <section>
        <h2>{REFERENCE_KINDS[reference.kind]}</h2>
        <p className="muted source">{reference.source}</p>
        <p className="hint">{reference.kind === 'site' ? 'É aberto de novo a cada comparação.' : `Lido ${formatAgo(reference.readAt)}. A revisão usa uma cópia.`}</p>
        {reference.notes.length > 0 && (
          <ul className="notes">
            {reference.notes.map((note) => (
              <li key={note}>{note}</li>
            ))}
          </ul>
        )}
        {reference.kind !== 'site' && (
          <div className="form-actions">
            <button
              className="button"
              disabled={isBusy}
              onClick={() =>
                void update(() => window.app.refreshReference(project.id)).then((done) => {
                  if (!done) return;
                  setVersion((current) => current + 1);
                  tell('Protótipo lido de novo.');
                })
              }
            >
              <RefreshCw size={14} aria-hidden /> Ler o original de novo
            </button>
            {reference.kind !== 'images' && (
              <label className="check">
                <input
                  type="checkbox"
                  checked={reference.online}
                  onChange={(event) => {
                    const online = event.target.checked;
                    void update(() => window.app.updateProject(project.id, { online })).then(() => setVersion((current) => current + 1));
                  }}
                />
                Deixar o protótipo usar a internet
              </label>
            )}
          </div>
        )}
        {reference.kind === 'site' && (
          <form
            className="inline-form"
            onSubmit={(event) => {
              event.preventDefault();
              const url = toUrl(another);
              if (!url) return setError('Escreva um endereço completo, sem usuário e senha.');
              void update(() => window.app.addAddress(project.id, url)).then((done) => done && setAnother(''));
            }}
          >
            <input className="field" aria-label="Outro endereço do protótipo" placeholder="https://" spellCheck={false} value={another} onChange={(event) => setAnother(event.target.value)} />
            <button className="button">Adicionar endereço</button>
          </form>
        )}
      </section>
      <section>
        <h2>Telas do protótipo</h2>
        <ul className="boards">
          {reference.boards.map((board) => {
            const users = screens.filter(({ boardId }) => boardId === board.id);
            return (
              <li key={board.id}>
                <BoardPicture key={version} projectId={project.id} board={board} />
                <strong>{board.title}</strong>
                <small className="muted">
                  {board.width} × {board.height}
                  {board.page && `, ${board.page}`}
                </small>
                {board.kind === 'image' && (
                  <label className="check">
                    Escala
                    <select value={board.scale} disabled={isBusy} onChange={(event) => void update(() => window.app.setScale(project.id, board.id, Number(event.target.value))).then(() => setVersion((current) => current + 1))}>
                      {[1, 1.5, 2, 3, 4].map((scale) => (
                        <option key={scale} value={scale}>
                          {scale.toLocaleString('pt-BR')}×
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                {users.length === 0 ? (
                  <button className="link" onClick={() => addScreen(board.id)}>
                    Pôr na revisão
                  </button>
                ) : (
                  // What took work to prepare only goes away in its own settings, where that is asked.
                  users.every(isUntouched) && (
                    <button className="link" onClick={() => attempt(changeScreens((all) => all.filter(({ boardId }) => boardId !== board.id)))}>
                      Tirar da revisão
                    </button>
                  )
                )}
              </li>
            );
          })}
        </ul>
      </section>
      {forgetting && (
        <ConfirmDialog title="Esquecer a sessão da aplicação?" action="Esquecer" onClose={() => setForgetting(false)} onConfirm={() => attempt(window.app.forgetSite(project.id).then(() => tell('A sessão foi apagada.')))}>
          <p>Login, carrinho e preferências guardados pelo site nesta revisão são apagados. Você precisará entrar de novo.</p>
        </ConfirmDialog>
      )}
    </main>
  );
}
