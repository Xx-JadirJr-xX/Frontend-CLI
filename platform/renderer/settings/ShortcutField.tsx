import { useEffect, useState } from 'react';
import { acceleratorLabel, toAccelerator } from '@platform/shared/accelerator';

/** Shows a key combination and takes another one by having the user press it. */
export function ShortcutField({ value, onChange }: { value: string | null; onChange: (accelerator: string | null) => void }) {
  const [recording, setRecording] = useState(false);
  const [works, setWorks] = useState(true);
  useEffect(() => {
    let current = true;
    void window.app.globalShortcutWorks().then((result) => current && setWorks(result));
    return () => {
      current = false;
    };
  }, [value]);
  return (
    <span className="shortcut-field">
      {value && !works && <small role="status">Outro programa está usando este atalho.</small>}
      <button
        className="button"
        aria-label={`Atalho para abrir o app: ${value ? acceleratorLabel(value) : 'nenhum'}. Trocar`}
        // The shortcuts of the app leave the keys alone meanwhile.
        data-recording={recording || undefined}
        onClick={() => setRecording(true)}
        onBlur={() => setRecording(false)}
        onKeyDown={(event) => {
          if (!recording || event.key === 'Tab') return;
          event.preventDefault();
          if (event.key === 'Escape') return setRecording(false);
          const accelerator = toAccelerator(event);
          if (!accelerator) return;
          setRecording(false);
          onChange(accelerator);
        }}
      >
        {recording ? 'Pressione as teclas…' : value ? <kbd>{acceleratorLabel(value)}</kbd> : 'Definir atalho'}
      </button>
      {value && !recording && (
        <button className="button" onClick={() => onChange(null)}>
          Desativar
        </button>
      )}
    </span>
  );
}
