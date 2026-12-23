import { attempt } from '@platform/renderer/notices';
import { ConfirmDialog } from '@platform/renderer/ui/ConfirmDialog';
import { useState } from 'react';
import type { Project, Screen } from '@tool/shared/model';
import { MAX_SIDE, isUntouched, newId } from '@tool/shared/screens';
import { changeScreen, changeScreens, openScreen, useReview } from '../store';

const PRESETS = [
  { name: 'Celular', width: 390, height: 844 },
  { name: 'Tablet', width: 768, height: 1024 },
  { name: 'Notebook', width: 1280, height: 800 },
  { name: 'Monitor', width: 1920, height: 1080 },
];

export function SetupTab({ project, screen }: { project: Project; screen: Screen }) {
  const [title, setTitle] = useState(screen.title);
  const [deleting, setDeleting] = useState(false);
  const isBusy = useReview((state) => state.work !== null || state.recording !== null);
  const board = project.reference.boards.find(({ id }) => id === screen.boardId);
  const change = (changes: Partial<Screen>) => attempt(changeScreen(screen.id, changes));

  const remove = () => {
    const at = project.screens.indexOf(screen);
    const next = project.screens[at + 1] ?? project.screens[at - 1];
    attempt(changeScreens((all) => all.filter(({ id }) => id !== screen.id)).then(() => next && openScreen(next.id)));
  };
  const duplicate = () => {
    const copy = { ...screen, id: newId(), title: `${screen.title} (cópia)`.slice(0, 200) };
    attempt(changeScreens((all) => all.flatMap((item) => (item.id === screen.id ? [item, copy] : [item]))).then(() => openScreen(copy.id, 'setup')));
  };
  return (
    <div className="setup">
      <section>
        <label className="form-row">
          Nome
          <input className="field" maxLength={200} value={title} onChange={(event) => setTitle(event.target.value)} onBlur={() => (title.trim() ? title !== screen.title && change({ title: title.trim() }) : setTitle(screen.title))} />
        </label>
        <label className="form-row">
          Tela do protótipo
          <select value={screen.boardId} onChange={(event) => change({ boardId: event.target.value })}>
            {!board && <option value={screen.boardId}>Não existe mais</option>}
            {project.reference.boards.map(({ id, title: name, page }) => (
              <option key={id} value={id}>
                {page ? `${page}: ${name}` : name}
              </option>
            ))}
          </select>
        </label>
        <div className="form-row">
          Tamanho da janela
          <div className="sizes">
            <SizeField key={`w${screen.width}`} label="Largura" value={screen.width} onChange={(width) => change({ width })} />
            ×
            <SizeField key={`h${screen.height}`} label="Altura" value={screen.height} onChange={(height) => change({ height })} />
            {board?.kind === 'page' &&
              PRESETS.map(({ name, width, height }) => (
                <button key={name} className="button" aria-pressed={screen.width === width && screen.height === height} onClick={() => change({ width, height })}>
                  {name}
                </button>
              ))}
          </div>
        </div>
        {board && (screen.width !== board.width) && <p className="hint">A tela foi desenhada com {board.width} px de largura. Os dois lados abrem com a mesma janela, então isto só faz sentido se o protótipo se adapta à largura.</p>}
      </section>
      <section>
        <h2>Áreas ignoradas</h2>
        <p className="hint">Para o que muda sozinho, como relógios e anúncios. Marque a área em Resultado, sobre o protótipo.</p>
        {screen.ignored.length > 0 && (
          <ul className="areas">
            {screen.ignored.map((area, index) => (
              <li key={`${area.x}-${area.y}-${area.width}-${area.height}-${index}`}>
                {Math.round(area.width)} × {Math.round(area.height)} em {Math.round(area.x)}, {Math.round(area.y)}
                <button className="link" onClick={() => change({ ignored: screen.ignored.filter((_, at) => at !== index) })}>
                  Deixar de ignorar
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className="form-actions">
        <button className="button" disabled={isBusy} onClick={duplicate}>
          Duplicar, para outro tamanho ou estado
        </button>
        <button className="button" data-kind="danger" disabled={isBusy} onClick={() => (isUntouched(screen) ? remove() : setDeleting(true))}>
          Tirar da revisão
        </button>
      </section>
      {deleting && (
        <ConfirmDialog title={`Tirar “${screen.title}” da revisão?`} action="Tirar" onClose={() => setDeleting(false)} onConfirm={remove}>
          <p>Os passos e as áreas ignoradas desta tela serão perdidos.</p>
        </ConfirmDialog>
      )}
    </div>
  );
}

function SizeField({ label, value, onChange }: { label: string; value: number; onChange: (value: number) => void }) {
  const [typed, setTyped] = useState(String(value));
  const save = () => {
    const next = Math.round(Number(typed));
    if (next >= 1 && next <= MAX_SIDE) {
      if (next !== value) onChange(next);
    } else setTyped(String(value));
  };
  return <input className="field size" type="number" min={1} max={MAX_SIDE} aria-label={label} value={typed} onChange={(event) => setTyped(event.target.value)} onBlur={save} onKeyDown={(event) => event.key === 'Enter' && save()} />;
}
