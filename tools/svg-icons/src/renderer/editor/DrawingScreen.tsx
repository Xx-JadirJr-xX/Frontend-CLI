import { ArrowLeft, Grid3x3, Redo2, Undo2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { attempt } from '@platform/renderer/notices';
import { Menu } from '@platform/renderer/ui/Menu';
import { MAX_NAME } from '@tool/shared/drawing';
import { readSvg, sizeOf } from '@tool/shared/svg/read';
import { RemoveDialog } from '../Library';
import { createLike, duplicateDrawing, go, move, rename, useApp, type EditorTab, type OpenDrawing } from '../store';
import { SvgImage } from '../SvgImage';
import { AdjustTab } from './AdjustTab';
import { CodeTab } from './CodeTab';
import { ExportTab } from './ExportTab';

const TABS: Record<EditorTab, string> = { adjust: 'Ajustar', code: 'Código', export: 'Exportar' };
const BACKGROUNDS = { paper: 'Transparente', light: 'Claro', dark: 'Escuro' };
type Background = keyof typeof BACKGROUNDS;
const REAL_SIZES = [16, 24, 32, 48, 64];

export function DrawingScreen({ drawing }: { drawing: OpenDrawing }) {
  const { tab, from } = useApp();
  const { id, name, steps, at, job } = drawing;
  const svg = steps[at]!.svg;
  const root = useMemo(() => readSvg(svg).root, [svg]);
  /** Why what is in the editor is not a drawing, if it is not. */
  const problem = useMemo(() => {
    if (drawing.code === null) return null;
    try {
      readSvg(drawing.code);
      return null;
    } catch (error) {
      return error as Error;
    }
  }, [drawing.code]);
  const [removing, setRemoving] = useState(false);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      // Fields have their own undo.
      if (!event.ctrlKey || event.altKey || (event.target as Element).closest('input:not([type="range"], [type="color"], [type="checkbox"]), textarea, .cm-editor') || document.querySelector('dialog[open]')) return;
      const key = event.key.toLowerCase();
      if (key === 'z') move(id, event.shiftKey ? 1 : -1);
      else if (key === 'y') move(id, 1);
      else return;
      event.preventDefault();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [id]);

  return (
    <main className="drawing" aria-label={name}>
      <header className="drawing-head">
        <button className="icon-button" aria-label="Voltar" title={from === 'library' ? 'Voltar à biblioteca' : 'Voltar às criações'} onClick={() => go({ name: from })}>
          <ArrowLeft size={17} />
        </button>
        <input className="drawing-name" aria-label="Nome do desenho" maxLength={MAX_NAME} value={name} onChange={(event) => rename(id, event.target.value)} />
        <button className="icon-button" aria-label="Desfazer" title={at ? `Desfazer: ${steps[at]!.label} (Ctrl+Z)` : 'Nada para desfazer'} disabled={!at || Boolean(job)} onClick={() => move(id, -1)}>
          <Undo2 size={17} />
        </button>
        <button className="icon-button" aria-label="Refazer" title={steps[at + 1] ? `Refazer: ${steps[at + 1]!.label} (Ctrl+Shift+Z)` : 'Nada para refazer'} disabled={!steps[at + 1] || Boolean(job)} onClick={() => move(id, 1)}>
          <Redo2 size={17} />
        </button>
        <Menu
          label="Mais ações"
          items={[
            { label: 'Duplicar', run: () => attempt(duplicateDrawing(id)) },
            { label: 'Criar outro neste estilo', run: () => createLike(drawing) },
            { label: 'Excluir', run: () => setRemoving(true) },
          ]}
        />
      </header>
      <Canvas svg={svg} name={name} busy={Boolean(job)} box={sizeOf(root)} />
      <section className="tools">
        <div className="tabs" role="tablist" aria-label="Ferramentas">
          {(Object.keys(TABS) as EditorTab[]).map((item) => (
            <button key={item} role="tab" id={`tab-${item}`} aria-selected={tab === item} aria-controls="tab-panel" onClick={() => useApp.setState({ tab: item })}>
              {TABS[item]}
            </button>
          ))}
        </div>
        <div className="tab-panel" id="tab-panel" role="tabpanel" aria-labelledby={`tab-${tab}`}>
          {tab === 'adjust' && <AdjustTab key={id} drawing={drawing} root={root} broken={problem !== null} />}
          {tab === 'code' && <CodeTab key={id} drawing={drawing} svg={svg} />}
          {tab === 'export' && <ExportTab key={id} drawing={drawing} svg={svg} root={root} broken={problem !== null} />}
        </div>
      </section>
      {removing && <RemoveDialog drawing={drawing} onClose={() => setRemoving(false)} />}
    </main>
  );
}

function Canvas({ svg, name, busy, box }: { svg: string; name: string; busy: boolean; box: { width: number; height: number } }) {
  const [background, setBackground] = useState<Background>('paper');
  const [grid, setGrid] = useState(false);
  const longest = Math.max(box.width, box.height);
  // Bigger grids would be a grey blur.
  const canGrid = longest <= 64;
  return (
    <section className="canvas" aria-busy={busy}>
      <div className="canvas-tools">
        <div className="segmented" role="group" aria-label="Fundo">
          {(Object.keys(BACKGROUNDS) as Background[]).map((id) => (
            <button key={id} aria-pressed={background === id} onClick={() => setBackground(id)}>
              {BACKGROUNDS[id]}
            </button>
          ))}
        </div>
        {canGrid && (
          <button className="icon-button" aria-label="Mostrar a grade" title="Mostrar a grade" aria-pressed={grid} onClick={() => setGrid(!grid)}>
            <Grid3x3 size={16} />
          </button>
        )}
      </div>
      <div className="stage" data-background={background}>
        <div className="sheet" style={{ aspectRatio: `${box.width} / ${box.height}`, ...(grid && canGrid && { '--cells-x': box.width, '--cells-y': box.height }) }} data-grid={(grid && canGrid) || undefined}>
          <SvgImage svg={svg} size={512} ink={background === 'dark' ? '#ffffff' : '#1c2029'} label={name} />
        </div>
        {busy && (
          <p className="busy" role="status">
            A IA está mudando o desenho…
          </p>
        )}
      </div>
      <div className="real-sizes" aria-label="Tamanhos reais">
        {(['light', 'dark'] as const).map((theme) => (
          <div key={theme} data-background={theme}>
            {REAL_SIZES.map((size) => (
              <figure key={size}>
                <SvgImage svg={svg} size={size} ink={theme === 'dark' ? '#ffffff' : '#1c2029'} label={`${size} pixels`} />
                <figcaption>{size}</figcaption>
              </figure>
            ))}
          </div>
        ))}
      </div>
    </section>
  );
}
