import { LoaderCircle } from 'lucide-react';
import { useEffect, useRef, useState, type UIEvent } from 'react';
import { errorText } from '@platform/renderer/ui/format';
import { FORMATS, type ConvertOptions } from '@tool/shared/convert';
import type { Preview } from '@tool/shared/ipc';
import { formatBytes, formatChange } from '../common/format';
import { latestOnly } from '../common/latest';
import { useUrl } from '../common/useUrl';
import { useConverter } from './store';

interface Request {
  id: string;
  options: ConvertOptions;
}

/** While the user is still moving a control. */
const PAUSE = 250;

/** The preview of what is selected, with the choices of now. */
function usePreview({ id, options }: Request): { shown: (Preview & Request) | null; error: string | null; busy: boolean } {
  const [state, setState] = useState<{ shown: (Preview & Request) | null; error: string | null; busy: boolean }>({ shown: null, error: null, busy: true });
  const queue = useRef<ReturnType<typeof latestOnly<Request, Preview>>>(null);
  useEffect(() => {
    const made = latestOnly<Request, Preview>(
      (request) => window.app.previewPicture(request.id, request.options),
      (request, preview, more) => setState({ shown: { ...preview, ...request }, error: null, busy: more }),
      (error, more) => setState({ shown: null, error: errorText(error), busy: more }),
    );
    queue.current = made;
    return made.stop;
  }, []);
  useEffect(() => {
    setState((before) => ({ ...before, busy: true }));
    const timer = setTimeout(() => queue.current?.ask({ id, options }), PAUSE);
    return () => clearTimeout(timer);
  }, [id, options]);
  // The picture of another file would be a lie.
  return state.shown && state.shown.id !== id ? { shown: null, error: null, busy: true } : state;
}

/** The original and the result side by side, at the same place of the picture. */
export function PreviewPane({ id }: { id: string }) {
  const options = useConverter((state) => state.options);
  const row = useConverter((state) => state.rows.find((row) => row.id === id));
  const { shown, error, busy } = usePreview({ id, options });
  const [real, setReal] = useState(false);
  const original = useUrl(shown?.original);
  const result = useUrl(shown?.result);
  const panes = useRef<HTMLDivElement>(null);
  if (!row) return null;

  const follow = ({ currentTarget: from }: UIEvent<HTMLDivElement>) => {
    for (const pane of panes.current!.querySelectorAll('.pane-picture')) {
      if (pane === from || (pane.scrollTop === from.scrollTop && pane.scrollLeft === from.scrollLeft)) continue;
      pane.scrollTo(from.scrollLeft, from.scrollTop);
    }
  };
  // On a screen with more points, one of the picture is one of the screen.
  const width = shown && real ? shown.width / window.devicePixelRatio : undefined;
  const picture = (url: string | undefined, label: string) => (
    <div className="pane-picture" data-real={real || undefined} onScroll={follow} tabIndex={0} aria-label={label}>
      {url && <img src={url} alt={label} style={{ width }} draggable={false} />}
    </div>
  );
  const frames = row.info?.frames ?? 1;
  const animated = frames > 1 && (row.info?.format === 'gif' || row.info?.format === 'webp');
  return (
    <section className="preview" aria-label="Prévia" aria-busy={busy}>
      <header>
        <strong title={row.name}>{row.name}</strong>
        {busy && <LoaderCircle className="spin muted" size={15} aria-label="Preparando a prévia" />}
        <div className="segments fit" role="group" aria-label="Tamanho na tela">
          <button aria-pressed={!real} onClick={() => setReal(false)}>
            Inteira
          </button>
          <button aria-pressed={real} onClick={() => setReal(true)}>
            100%
          </button>
        </div>
      </header>
      {error ? (
        <p className="preview-error error" role="alert">
          {error}
        </p>
      ) : (
        <div ref={panes} className="panes">
          <figure>
            {picture(original, 'Original')}
            <figcaption>
              Original <b>{formatBytes(row.size)}</b>
            </figcaption>
          </figure>
          <figure>
            {picture(result, 'Convertida')}
            <figcaption>
              {FORMATS[shown?.options.format ?? options.format].label}{' '}
              {shown && (
                <>
                  <b data-testid="result-size">{formatBytes(shown.result.length)}</b>
                  <span className="muted">
                    {formatChange(row.size, shown.result.length)} · {shown.width} × {shown.height}
                  </span>
                </>
              )}
            </figcaption>
          </figure>
        </div>
      )}
      {animated && options.format !== 'webp' && <p className="hint">Esta imagem é animada. Só o primeiro quadro vai para {FORMATS[options.format].label}. Em WebP, a animação continua.</p>}
      {frames > 1 && !animated && <p className="hint">Este arquivo tem {frames} imagens. Só a primeira é convertida.</p>}
    </section>
  );
}
