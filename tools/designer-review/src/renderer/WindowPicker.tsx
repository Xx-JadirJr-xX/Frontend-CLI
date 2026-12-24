import { errorText } from '@platform/renderer/ui/format';
import { AppWindow, FolderOpen, RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import type { Choice, WindowChoice } from '@tool/shared/ipc';

/** Picks a program of Windows: one that is open, or the file of one that is not. */
export function WindowPicker({ value, onChange }: { value: Choice | null; onChange: (choice: Choice) => void }) {
  const [windows, setWindows] = useState<WindowChoice[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(() => {
    setWindows(null);
    setError(null);
    window.app.listWindows().then(setWindows, (reason: unknown) => {
      setWindows([]);
      setError(errorText(reason));
    });
  }, []);
  useEffect(load, [load]);
  const choose = () =>
    void window.app.chooseProgram().then(
      (choice) => choice && onChange(choice),
      (reason: unknown) => setError(errorText(reason)),
    );
  return (
    <div className="window-picker">
      {windows === null ? (
        <p className="muted">Procurando janelas…</p>
      ) : windows.length === 0 ? (
        <p className="muted">Nenhuma janela aberta. Abra o programa e atualize a lista, ou escolha o arquivo dele.</p>
      ) : (
        <ul className="windows" role="radiogroup" aria-label="Janelas abertas">
          {windows.map((item) => (
            <li key={item.id}>
              <button type="button" role="radio" aria-checked={value?.id === item.id} onClick={() => onChange(item)}>
                <AppWindow size={16} aria-hidden />
                <span>
                  {item.name}
                  <small>
                    {item.program}, {item.width} × {item.height}
                  </small>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {value && !windows?.some(({ id }) => id === value.id) && <p>Escolhido: {value.name}</p>}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="form-actions">
        <button type="button" className="button" onClick={load}>
          <RefreshCw size={14} aria-hidden /> Atualizar a lista
        </button>
        <button type="button" className="button" onClick={choose}>
          <FolderOpen size={14} aria-hidden /> Escolher outro programa
        </button>
      </div>
    </div>
  );
}
