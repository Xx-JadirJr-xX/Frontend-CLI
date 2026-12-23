import { Sparkles, Square } from 'lucide-react';
import { useMemo, useState } from 'react';
import { attempt } from '@platform/renderer/notices';
import { errorText } from '@platform/renderer/ui/format';
import { INK, paletteOf, replaceColor, UNSAID, type PaletteColor } from '@tool/shared/svg/colors';
import { sizeOf, type SvgElement } from '@tool/shared/svg/read';
import { writeSvg } from '@tool/shared/svg/write';
import { setEnds, setStrokeWidth, strokeOf } from '@tool/shared/svg/stroke';
import { AiPicker, useAi } from '../AiPicker';
import { setWish, useDraft } from '../draft';
import { adjust, applyStep, applyTree, dropCode, type OpenDrawing } from '../store';

const bytes = new Intl.NumberFormat('pt-BR');
const sizeText = (text: string) => new TextEncoder().encode(text).length;

export function AdjustTab({ drawing, root, broken }: { drawing: OpenDrawing; root: SvgElement; broken: boolean }) {
  const { id, job } = drawing;
  const locked = Boolean(job) || broken;
  return (
    <>
      {broken && <BrokenCode id={id} />}
      <Ask drawing={drawing} disabled={broken} />
      <Colors id={id} svg={drawing.steps[drawing.at]!.svg} root={root} disabled={locked} />
      <Lines id={id} root={root} disabled={locked} />
      <Clean drawing={drawing} disabled={locked} />
    </>
  );
}

/** Any change from here would take the place of what is in the editor. */
export function BrokenCode({ id }: { id: string }) {
  return (
    <p className="notice-box" role="status">
      O código tem um erro, e aqui está o último desenho válido. Corrija-o na aba Código ou{' '}
      <button className="link" onClick={() => dropCode(id)}>
        descarte o que foi escrito
      </button>
      .
    </p>
  );
}

function Ask({ drawing: { id, job }, disabled }: { drawing: OpenDrawing; disabled: boolean }) {
  const wish = useDraft((state) => state.wishes[id] ?? '');
  const ai = useAi();
  const [error, setError] = useState<string | null>(null);
  const ready = Boolean(ai && wish.trim() && !job && !disabled);
  const send = () => {
    if (!ready) return;
    setError(null);
    adjust(id, wish.trim(), ai!).catch((reason: unknown) => setError(errorText(reason)));
  };
  return (
    <section>
      <h2>Pedir à IA</h2>
      <textarea
        rows={3}
        maxLength={4000}
        aria-label="O que mudar"
        placeholder="Mais fino, sem a sombra, com a porta aberta…"
        value={wish}
        readOnly={Boolean(job)}
        onChange={(event) => setWish(id, event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && event.ctrlKey) send();
        }}
      />
      <AiPicker disabled={Boolean(job)} />
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {job ? (
        <button className="button" onClick={() => attempt(window.app.cancelJob(job))}>
          <Square size={13} /> Cancelar
        </button>
      ) : (
        <button className="button" data-kind="primary" disabled={!ready} title="Ctrl+Enter" onClick={send}>
          <Sparkles size={15} /> Mudar
        </button>
      )}
    </section>
  );
}

const MAX_ROWS = 24;
const nameOf = ({ key }: PaletteColor) => (key === INK ? 'Cor do texto' : key === UNSAID ? 'Preto padrão' : key);

/** The list as it was when a colour began to be changed, so that no line moves under the pointer. */
interface Editing {
  svg: string;
  rows: PaletteColor[];
  index: number;
  /** The drawing and the colour before the change, from which each new choice starts. */
  base: SvgElement;
  key: string;
}

function Colors({ id, svg, root, disabled }: { id: string; svg: string; root: SvgElement; disabled: boolean }) {
  const [last, setLast] = useState<Editing | null>(null);
  // Anything that changes the drawing from elsewhere begins the list again.
  const editing = last?.svg === svg ? last : null;
  const palette = useMemo(() => paletteOf(root), [root]);
  const rows = editing?.rows ?? palette;
  const change = (index: number, next: string) => {
    const { base, key } = editing?.index === index ? editing : { base: root, key: rows[index]!.key };
    const result = writeSvg(replaceColor(base, key, next));
    const now = { ...rows[index]!, key: next + (key.length === 9 && key.startsWith('#') ? key.slice(7) : ''), hex: next };
    // The same as what goes in the drawing, so the list knows it is still about it.
    setLast({ svg: result, base, key, index, rows: rows.map((row, at) => (at === index ? now : row)) });
    applyStep(id, result, 'Cor', `color-${index}`);
  };
  return (
    <section>
      <h2>Cores</h2>
      {!rows.length && <p className="hint">O desenho não tem cores que possam ser trocadas aqui.</p>}
      <ul className="palette-list">
        {rows.slice(0, MAX_ROWS).map((color, index) => (
          <li key={index}>
            <input type="color" aria-label={`Trocar ${nameOf(color)}`} value={color.hex ?? '#000000'} disabled={disabled} onChange={(event) => change(index, event.target.value)} />
            <span className="mono ellipsis">{nameOf(color)}</span>
            {color.key !== INK && (
              <button className="link" disabled={disabled} title="Usa currentColor: o desenho fica da cor do texto de onde for colocado" onClick={() => applyTree(id, replaceColor(root, color.key, 'currentColor'), 'Cor do texto')}>
                Usar a do texto
              </button>
            )}
          </li>
        ))}
      </ul>
      {rows.length > MAX_ROWS && <p className="hint">E outras {rows.length - MAX_ROWS}, menos usadas.</p>}
    </section>
  );
}

function Lines({ id, root, disabled }: { id: string; root: SvgElement; disabled: boolean }) {
  const stroke = useMemo(() => strokeOf(root), [root]);
  if (!stroke) return null;
  const { width, height } = sizeOf(root);
  const largest = Math.max(width, height) / 6;
  const step = Number((Math.max(width, height) / 240).toPrecision(1));
  const change = (next: number) => {
    if (next > 0) applyTree(id, setStrokeWidth(root, next), 'Espessura', 'stroke');
  };
  return (
    <section>
      <h2>Linhas</h2>
      <label className="slider">
        <span>Espessura</span>
        <input type="range" aria-label="Espessura das linhas" min={step} max={Math.max(largest, stroke.width)} step={step} value={stroke.width} disabled={disabled} onChange={(event) => change(event.target.valueAsNumber)} />
        <output>{bytes.format(stroke.width)}</output>
      </label>
      <label className="slider">
        <span>Pontas</span>
        <select value={stroke.ends} disabled={disabled} onChange={(event) => applyTree(id, setEnds(root, event.target.value as 'round' | 'straight'), 'Pontas')}>
          <option value="round">Arredondadas</option>
          <option value="straight">Retas</option>
        </select>
      </label>
    </section>
  );
}

function Clean({ drawing: { id, steps, at }, disabled }: { drawing: OpenDrawing; disabled: boolean }) {
  const svg = steps[at]!.svg;
  const [decimals, setDecimals] = useState(2);
  const [working, setWorking] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const before = sizeText(svg);
  const clean = async () => {
    setWorking(true);
    try {
      const next = await window.app.cleanDrawing(svg, decimals);
      const after = sizeText(next);
      if (after >= before) return setResult('Já estava limpo.');
      applyStep(id, next, 'Limpeza');
      setResult(`De ${bytes.format(before)} para ${bytes.format(after)} bytes, ${Math.round((1 - after / before) * 100)}% menor.`);
    } finally {
      setWorking(false);
    }
  };
  return (
    <section>
      <h2>Limpar</h2>
      <p className="hint">Tira o que não faz diferença e arredonda os números. Hoje: {bytes.format(before)} bytes.</p>
      <label className="slider">
        <span>Casas decimais</span>
        <select value={decimals} disabled={disabled || working} onChange={(event) => setDecimals(Number(event.target.value))}>
          {[0, 1, 2, 3, 4].map((count) => (
            <option key={count}>{count}</option>
          ))}
        </select>
      </label>
      <button className="button" disabled={disabled || working} onClick={() => attempt(clean())}>
        Limpar
      </button>
      {result && <p role="status">{result}</p>}
    </section>
  );
}
