import { ClipboardPaste, FolderOpen, ImageIcon, LoaderCircle, Trash2, WandSparkles } from 'lucide-react';
import { useEffect, useState } from 'react';
import { attempt, tell } from '@platform/renderer/notices';
import { ConfirmDialog } from '@platform/renderer/ui/ConfirmDialog';
import { formatAgo } from '@platform/renderer/ui/format';
import type { Work } from '@tool/shared/ipc';
import { useUrl } from '../common/useUrl';
import { openWith, useEditor } from './store';

export const openFile = () => attempt(openWith(() => window.app.openPicture(null)));

export const openCopied = () =>
  attempt(
    openWith(async () => {
      const opened = await window.app.openClipboard();
      if (!opened) tell('Não há nenhuma imagem na área de transferência.');
      return opened;
    }),
  );

function WorkCard({ work, onDelete }: { work: Work; onDelete: () => void }) {
  const url = useUrl(work.thumbnail);
  return (
    <li className="work">
      <button className="work-open" onClick={() => attempt(openWith(() => window.app.openWork(work.id)))}>
        <span className="work-picture">{url ? <img src={url} alt="" /> : <ImageIcon size={24} aria-hidden />}</span>
        <span className="picture-name" title={work.name}>
          {work.name}
        </span>
        <small className="muted">{formatAgo(work.changedAt)}</small>
      </button>
      <button className="icon-button" aria-label={`Apagar as edições de ${work.name}`} onClick={onDelete}>
        <Trash2 size={15} />
      </button>
    </li>
  );
}

/** What the editor shows with nothing open. */
export function Home({ hidden }: { hidden: boolean }) {
  const opening = useEditor((state) => state.opening);
  const [works, setWorks] = useState<Work[]>([]);
  const [deleting, setDeleting] = useState<Work | null>(null);
  const load = () => attempt(window.app.listWorks().then(setWorks));
  useEffect(load, [hidden]);
  return (
    <main className="empty editor-home" hidden={hidden} aria-busy={opening}>
      {opening ? <LoaderCircle className="spin" size={40} aria-label="Abrindo" /> : <WandSparkles size={40} aria-hidden />}
      <h1>Editar uma imagem</h1>
      <p className="muted">Arraste um arquivo para cá, abra ou cole.</p>
      <div className="empty-actions">
        <button className="button" data-kind="primary" disabled={opening} onClick={openFile}>
          <FolderOpen size={15} aria-hidden /> Abrir imagem
        </button>
        <button className="button" disabled={opening} onClick={openCopied}>
          <ClipboardPaste size={15} aria-hidden /> Colar <kbd>Ctrl+V</kbd>
        </button>
      </div>
      {works.length > 0 && (
        <section className="works" aria-labelledby="works-title">
          <h2 id="works-title">Continuar de onde parou</h2>
          <ul>
            {works.map((work) => (
              <WorkCard key={work.id} work={work} onDelete={() => setDeleting(work)} />
            ))}
          </ul>
          <p className="hint">Cada edição guarda aqui, neste computador, uma cópia da imagem original, em que ainda se vê o que foi escondido. Apague as que não vai mais usar.</p>
        </section>
      )}
      {deleting && (
        <ConfirmDialog title="Apagar estas edições?" action="Apagar" onConfirm={() => attempt(window.app.deleteWork(deleting.id).then(load))} onClose={() => setDeleting(null)}>
          <p>
            As edições de "{deleting.name}" e a cópia da original guardada aqui serão apagadas. O arquivo original e os que você salvou continuam onde estão.
          </p>
        </ConfirmDialog>
      )}
    </main>
  );
}
