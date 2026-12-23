import { Search } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { attempt } from '@platform/renderer/notices';
import { ConfirmDialog } from '@platform/renderer/ui/ConfirmDialog';
import { Menu } from '@platform/renderer/ui/Menu';
import type { DrawingSummary } from '@tool/shared/drawing';
import { createLike, duplicateDrawing, openDrawing, removeDrawing, useApp } from './store';
import { SvgImage } from './SvgImage';

const PAGE = 60;

export function Library({ onImport }: { onImport: () => void }) {
  const version = useApp((state) => state.libraryVersion);
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(PAGE);
  const [found, setFound] = useState<{ drawings: DrawingSummary[]; total: number } | null>(null);
  const [removing, setRemoving] = useState<DrawingSummary | null>(null);
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => field.current?.focus(), []);
  useEffect(() => {
    let current = true;
    attempt(window.app.listDrawings(query, limit).then((result) => current && setFound(result)));
    return () => {
      current = false;
    };
  }, [query, limit, version]);

  return (
    <main className="library">
      <header>
        <h1>Biblioteca</h1>
        <label className="search">
          <Search size={15} aria-hidden />
          <input
            ref={field}
            type="search"
            aria-label="Buscar na biblioteca"
            placeholder="Buscar pelo nome ou pelo pedido"
            maxLength={200}
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setLimit(PAGE);
            }}
          />
        </label>
        <button className="button" onClick={onImport}>
          Importar SVG
        </button>
      </header>
      {found?.total === 0 && <p className="hint">{query ? 'Nenhum desenho com essas palavras.' : 'Os desenhos que você abrir ou importar aparecem aqui.'}</p>}
      <ul className="cards">
        {found?.drawings.map((drawing) => (
          <li key={drawing.id} className="card">
            <button onClick={() => attempt(openDrawing(drawing.id))} aria-label={`Abrir ${drawing.name}`}>
              <span className="paper">
                <SvgImage svg={drawing.svg} size={96} label="" />
              </span>
            </button>
            <span className="card-name">
              <span className="ellipsis" title={drawing.name}>
                {drawing.name}
              </span>
              <Menu
                label={`Ações de ${drawing.name}`}
                items={[
                  { label: 'Duplicar', run: () => attempt(duplicateDrawing(drawing.id)) },
                  { label: 'Criar outro neste estilo', run: () => createLike(drawing) },
                  { label: 'Excluir', run: () => setRemoving(drawing) },
                ]}
              />
            </span>
          </li>
        ))}
      </ul>
      {found && found.total > found.drawings.length && (
        <button className="button" onClick={() => setLimit(Math.min(1000, limit + PAGE))}>
          Mostrar mais ({found.total - found.drawings.length})
        </button>
      )}
      {removing && <RemoveDialog drawing={removing} onClose={() => setRemoving(null)} />}
    </main>
  );
}

export function RemoveDialog({ drawing, onClose }: { drawing: { id: string; name: string }; onClose: () => void }) {
  return (
    <ConfirmDialog title={`Excluir “${drawing.name}”?`} action="Excluir" onConfirm={() => attempt(removeDrawing(drawing.id))} onClose={onClose}>
      <p>O desenho e os passos dele serão apagados. O que já foi exportado continua onde está.</p>
    </ConfirmDialog>
  );
}
