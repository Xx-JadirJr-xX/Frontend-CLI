import { attempt } from '@platform/renderer/notices';
import { CaseSensitive, Regex } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { SessionSnapshot } from '@platform/shared/session';
import type { TextMatch, TextSearchResult } from '@tools/ia-desktop/shared/workspace';
import { openFile } from '../editor/documents';
import { focusAsked } from '../shell/focusRequest';
import { workMarker } from './ChangesTab';
import { errorText } from '@platform/renderer/ui/format';

/** Kept while the user looks at a result and comes back. */
const remembered = { query: '', regex: false, matchCase: false };

export function SearchTab({ session }: { session: SessionSnapshot }) {
  const { cwd } = session;
  const marker = workMarker(session);
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (focusAsked('search')) field.current?.focus();
  }, []);
  const [options, setOptions] = useState({ ...remembered });
  const [found, setFound] = useState<{ for: string; result: TextSearchResult } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { query, regex, matchCase } = options;
  const asked = JSON.stringify([cwd, query, regex, matchCase]);
  /** Only while it answers what the controls say. */
  const result = found?.for === asked ? found.result : null;
  const change = (values: Partial<typeof options>) => {
    Object.assign(remembered, values);
    setOptions({ ...options, ...values });
  };

  useEffect(() => {
    setError(null);
    if (!query) return;
    let current = true;
    const timer = setTimeout(() => {
      window.app.searchText(cwd, { query, regex, matchCase }).then(
        (latest) => current && setFound({ for: asked, result: latest }),
        (reason: unknown) => current && (setFound(null), setError(errorText(reason))),
      );
    }, 250);
    return () => {
      current = false;
      clearTimeout(timer);
    };
    // `marker` changes when an agent may have changed the files.
  }, [asked, marker]);

  const files = new Map<string, TextMatch[]>();
  for (const match of result?.matches ?? []) files.set(match.path, [...(files.get(match.path) ?? []), match]);
  return (
    <>
      <div className="panel-bar text-search">
        <input ref={field} className="field" aria-label="Buscar no projeto" placeholder="Buscar no projeto" value={query} onChange={(event) => change({ query: event.target.value })} />
        <button className="icon-button" aria-label="Diferenciar maiúsculas" title="Diferenciar maiúsculas" aria-pressed={matchCase} onClick={() => change({ matchCase: !matchCase })}>
          <CaseSensitive size={16} />
        </button>
        <button className="icon-button" aria-label="Expressão regular" title="Expressão regular" aria-pressed={regex} onClick={() => change({ regex: !regex })}>
          <Regex size={15} />
        </button>
      </div>
      {error && <p className="error panel-note">{error}</p>}
      {result && (
        <p className="panel-note" role="status">
          {result.matches.length === 0
            ? 'Nada encontrado.'
            : `${result.more ? 'Mais de ' : ''}${result.matches.length} ${result.matches.length === 1 ? 'resultado' : 'resultados'} em ${files.size} ${files.size === 1 ? 'arquivo' : 'arquivos'}`}
        </p>
      )}
      <div className="search-results">
        {[...files].map(([path, matches]) => (
          <section key={path}>
            <h3 title={path}>
              {path.slice(path.lastIndexOf('/') + 1)} <small>{path.slice(0, Math.max(0, path.lastIndexOf('/')))}</small>
            </h3>
            <ul>
              {matches.map(({ line, text }) => (
                <li key={line}>
                  <button onClick={() => attempt(openFile(cwd, path, line))}>
                    <span className="line-number">{line}</span>
                    <code>{text.trim()}</code>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </>
  );
}
