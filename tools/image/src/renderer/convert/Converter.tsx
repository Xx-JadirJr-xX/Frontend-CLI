import { FolderPlus, ImagePlus, Images } from 'lucide-react';
import { useEffect } from 'react';
import { attempt } from '@platform/renderer/notices';
import { useActivity } from '@platform/renderer/useActivity';
import { OptionsPanel } from './OptionsPanel';
import { PictureList } from './PictureList';
import { PreviewPane } from './PreviewPane';
import { addRows, followConversion, removeRows, useConverter } from './store';

export const addPictures = () => attempt(window.app.pickPictures().then(addRows));
export const addFolder = () => attempt(window.app.pickPictureFolder().then(addRows));

function AddButtons() {
  return (
    <>
      <button className="button" onClick={addPictures}>
        <ImagePlus size={15} aria-hidden /> Adicionar imagens
      </button>
      <button className="button" onClick={addFolder}>
        <FolderPlus size={15} aria-hidden /> Adicionar pasta
      </button>
    </>
  );
}

export function Converter({ hidden, onEdit }: { hidden: boolean; onEdit: (id: string) => void }) {
  const { rows, selected, running } = useConverter();
  useEffect(followConversion, []);
  useActivity(running ? { text: `Convertendo ${rows.length} imagens`, tone: 'info' } : null);
  if (!rows.length)
    return (
      <main className="blank" hidden={hidden}>
        <Images size={40} aria-hidden />
        <h1>Converter imagens</h1>
        <p className="muted">Arraste arquivos ou pastas para cá. Tudo acontece no seu computador.</p>
        <div className="empty-actions">
          <AddButtons />
        </div>
        <p className="hint">Abre PNG, JPEG, WebP, GIF, AVIF, BMP, TIFF, SVG e ICO. Grava em JPEG, PNG, WebP e AVIF.</p>
      </main>
    );
  return (
    <main className="converter" hidden={hidden}>
      <section className="list" aria-label="Imagens para converter">
        <header>
          <AddButtons />
          <button className="link" disabled={running} onClick={() => removeRows(rows.map(({ id }) => id))}>
            Limpar
          </button>
        </header>
        <PictureList onEdit={onEdit} />
      </section>
      {selected && <PreviewPane id={selected} />}
      <OptionsPanel />
    </main>
  );
}
