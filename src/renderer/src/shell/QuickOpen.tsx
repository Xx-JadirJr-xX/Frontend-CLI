import { useEffect, useState } from 'react';
import { openFile } from '../editor/documents';
import { useApp } from '../store';
import { Palette } from './Palette';

/** Goes to a file by a few letters of its name. `name:42` goes to a line. */
export function QuickOpen({ cwd }: { cwd: string }) {
  const attempt = useApp((state) => state.attempt);
  const [query, setQuery] = useState('');
  const [found, setFound] = useState<{ query: string; paths: string[] } | null>(null);
  const [, name = '', line] = /^(.*?)(?::(\d*))?$/.exec(query) ?? [];

  useEffect(() => {
    let current = true;
    attempt(window.app.searchFiles(cwd, name, 50, false).then((paths) => current && setFound({ query: name, paths })));
    return () => {
      current = false;
    };
  }, [cwd, name, attempt]);

  const paths = found?.query === name ? found.paths : [];
  return (
    <Palette
      label="Abrir arquivo"
      placeholder="Nome do arquivo. Use nome:42 para ir a uma linha"
      query={query}
      onQuery={setQuery}
      items={paths.map((path) => {
        const slash = path.lastIndexOf('/');
        return {
          id: path,
          content: (
            <>
              <span className="palette-title">{path.slice(slash + 1)}</span>
              <small className="palette-path">{path.slice(0, Math.max(0, slash))}</small>
            </>
          ),
          run: () => attempt(openFile(cwd, path, line ? Number(line) : undefined)),
        };
      })}
      empty={found?.query === name ? 'Nenhum arquivo com esse nome.' : 'Procurando…'}
    />
  );
}
