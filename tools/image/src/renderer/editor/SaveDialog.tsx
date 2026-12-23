import { useEffect, useRef, useState } from 'react';
import { tell } from '@platform/renderer/notices';
import { errorText } from '@platform/renderer/ui/format';
import { DEFAULT_OPTIONS, forFormat, OUTPUT_FORMATS, type EncodeOptions } from '@tool/shared/convert';
import type { DrawnPixels, Prepared } from '@tool/shared/ipc';
import { EncodeFields } from '../common/EncodeFields';
import { formatBytes } from '../common/format';
import { latestOnly } from '../common/latest';
import type { Editing } from './store';
import { finalPixels } from './usePainting';

const PAUSE = 250;

/** How the file is written, and how large it gets. The place comes after, in the window of the system. */
export function SaveDialog({ editing, onClose }: { editing: Editing; onClose: () => void }) {
  const { work, format, hasDetails } = editing;
  const dialog = useRef<HTMLDialogElement>(null);
  const [options, setOptions] = useState<EncodeOptions>(() => {
    const { background, keepDetails } = DEFAULT_OPTIONS;
    const same = OUTPUT_FORMATS.find((id) => id === format) ?? 'png';
    return { ...forFormat(same), background, keepDetails, ...(same === 'jpeg' && { quality: 90 }) };
  });
  const [ready, setReady] = useState<({ options: EncodeOptions } & Prepared) | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** The file is ready, and only the place did not work. Another one may. */
  const [refused, setRefused] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const pixels = useRef<Promise<DrawnPixels>>(null);
  const queue = useRef<{ ask: (options: EncodeOptions) => void }>(null);
  useEffect(() => {
    dialog.current?.showModal();
    // The first field would look like the chosen one.
    dialog.current?.querySelector<HTMLInputElement>('input:checked')?.focus();
    // Drawn once: nothing changes behind this window.
    pixels.current = finalPixels();
    const made = latestOnly<EncodeOptions, Prepared>(
      async (options) => window.app.prepareResult(work, await pixels.current!, options),
      (options, prepared) => {
        setError(null);
        setReady({ options, ...prepared });
      },
      (reason) => setError(errorText(reason)),
    );
    queue.current = made;
    return made.stop;
  }, [work]);
  useEffect(() => {
    const timer = setTimeout(() => queue.current?.ask(options), PAUSE);
    return () => clearTimeout(timer);
  }, [options]);
  const isReady = ready?.options === options;
  const save = async () => {
    if (!ready || !isReady) return;
    setSaving(true);
    setRefused(null);
    try {
      const name = await window.app.saveResult(ready.id);
      if (!name) return;
      tell(`"${name}" foi salva.`);
      dialog.current?.close();
    } catch (reason) {
      setRefused(errorText(reason));
    } finally {
      setSaving(false);
    }
  };
  return (
    <dialog ref={dialog} className="confirm save" aria-labelledby="save-title" onClose={onClose}>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <h2 id="save-title">Salvar imagem</h2>
        <EncodeFields options={options} onChange={(changes) => setOptions({ ...options, ...changes })} />
        {options.keepDetails && !hasDetails && <p className="hint">Esta imagem não tem dados de foto.</p>}
        {error ? (
          <p className="error" role="alert">
            {error}
          </p>
        ) : (
          <p role="status">{isReady ? `O arquivo terá ${formatBytes(ready.size)}.` : 'Calculando o tamanho…'}</p>
        )}
        {refused && (
          <p className="error" role="alert">
            {refused}
          </p>
        )}
        <div className="request-actions">
          <button className="button" type="button" onClick={() => dialog.current?.close()}>
            Cancelar
          </button>
          <button className="button" data-kind="primary" disabled={!isReady || saving || error !== null}>
            Escolher onde salvar
          </button>
        </div>
      </form>
    </dialog>
  );
}
