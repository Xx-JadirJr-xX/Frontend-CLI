import { useEffect, useRef, useState } from 'react';
import { create } from 'zustand';
import { tell } from '@platform/renderer/notices';
import { errorText } from '@platform/renderer/ui/format';
import { exportScenarios, FORMAT_IDS, FORMATS, type Format } from '@tool/shared/export';
import type { Suite } from '@tool/shared/suite';

export const useExport = create<{ open: boolean }>()(() => ({ open: false }));

const ABOUT: Record<Format, string> = {
  markdown: 'Um roteiro para ler, para a wiki ou para uma tarefa',
  csv: 'Uma tabela para o Excel, separada por ponto e vírgula',
  gherkin: 'Dado, Quando, Então, para o Cucumber e parecidos',
};

export function ExportDialog({ suite }: { suite: Suite }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const accepted = suite.scenarios.filter(({ review }) => review === 'accepted');
  const kept = suite.scenarios.filter(({ review }) => review !== 'rejected');
  const [onlyAccepted, setOnlyAccepted] = useState(accepted.length > 0);
  const [format, setFormat] = useState<Format>('markdown');
  const [error, setError] = useState<string | null>(null);
  const chosen = onlyAccepted ? accepted : kept;
  useEffect(() => dialog.current?.showModal(), []);

  const finish = (action: Promise<string | null>) =>
    void action.then(
      (message) => {
        if (!message) return;
        tell(message);
        dialog.current?.close();
      },
      (reason: unknown) => setError(errorText(reason)),
    );
  const save = () => finish(window.app.exportSuite(suite.id, format, onlyAccepted).then((name) => name && `Salvo em ${name}.`));
  const copy = () => finish(navigator.clipboard.writeText(exportScenarios(format, suite.title, chosen).replace(/^\uFEFF/, '')).then(() => 'Copiado.'));

  return (
    <dialog ref={dialog} className="confirm export" aria-labelledby="export-title" onClose={() => useExport.setState({ open: false })}>
      <h2 id="export-title">Exportar os cenários</h2>
      <fieldset>
        <legend>Quais</legend>
        <label>
          <input type="radio" name="which" checked={onlyAccepted} disabled={!accepted.length} onChange={() => setOnlyAccepted(true)} /> Só os aceitos ({accepted.length})
        </label>
        <label>
          <input type="radio" name="which" checked={!onlyAccepted} onChange={() => setOnlyAccepted(false)} /> Todos, menos os recusados ({kept.length})
        </label>
      </fieldset>
      <fieldset>
        <legend>Formato</legend>
        {FORMAT_IDS.map((id) => (
          <label key={id}>
            <input type="radio" name="format" checked={format === id} onChange={() => setFormat(id)} />
            <span>
              {FORMATS[id].name}
              <small>{ABOUT[id]}</small>
            </span>
          </label>
        ))}
      </fieldset>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="request-actions">
        <button className="button" onClick={() => dialog.current?.close()}>
          Cancelar
        </button>
        <button className="button" disabled={!chosen.length} onClick={copy}>
          Copiar
        </button>
        <button className="button" data-kind="primary" disabled={!chosen.length} onClick={save}>
          Salvar arquivo
        </button>
      </div>
    </dialog>
  );
}
