import { attempt } from '@platform/renderer/notices';
import { ShieldAlert } from 'lucide-react';
import { useState } from 'react';
import { DATA_MARK, type Commands, type Review } from '@tool/shared/review';

const FIELDS = [
  { name: 'folder', label: 'Pasta, dentro do repositório' },
  { name: 'install', label: 'Preparar' },
  { name: 'build', label: 'Compilar' },
  { name: 'test', label: 'Testar' },
  { name: 'run', label: 'Abrir o aplicativo' },
] as const;

/** Nothing of the pull request runs before this is answered. */
export function CommandsForm({ review, asking }: { review: Review; asking: NonNullable<Review['asking']> }) {
  const [commands, setCommands] = useState<Commands>(asking.commands);
  const [busy, setBusy] = useState(false);
  const answer = (value: Commands | null) => {
    setBusy(true);
    attempt(window.app.answerCommands(review.id, value).finally(() => setBusy(false)));
  };
  return (
    <form
      className="panel"
      aria-labelledby="commands-title"
      onSubmit={(event) => {
        event.preventDefault();
        answer(commands);
      }}
    >
      <h2 id="commands-title">Estes comandos podem rodar?</h2>
      <p className="notice">
        <ShieldAlert size={16} aria-hidden />
        <span>
          Eles executam o código da PR neste computador, com o seu usuário.
          {review.info?.fork && ' Esta PR vem de uma cópia do repositório que é de outra pessoa: confira a mudança antes.'}
        </span>
      </p>
      <p className="muted">{asking.saved ? 'São os que você aprovou da última vez neste repositório.' : 'A IA tirou estes comandos dos arquivos do projeto.'} Corrija o que precisar. Um campo vazio não roda nada.</p>
      {FIELDS.map(({ name, label }) => (
        <label key={name} className="command-field">
          {label}
          <input className="field" spellCheck={false} value={commands[name]} onChange={(event) => setCommands({ ...commands, [name]: event.target.value })} />
        </label>
      ))}
      <p className="muted">
        Em “Abrir o aplicativo”, <code>{DATA_MARK}</code> vira uma pasta de dados só do teste. {commands.run.trim() && !commands.run.includes(DATA_MARK) && 'Sem ele, confira se o app não vai usar os seus dados de verdade.'}
      </p>
      {commands.notes && <p className="muted">Observação da IA: {commands.notes}</p>}
      <div className="form-actions">
        <button className="button" data-kind="primary" disabled={busy}>
          Permitir e continuar
        </button>
        <button type="button" className="button" disabled={busy} onClick={() => answer(null)}>
          Não executar
        </button>
      </div>
    </form>
  );
}
