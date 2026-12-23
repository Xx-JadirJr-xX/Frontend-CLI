import { FlipHorizontal2, FlipVertical2, Link2, Link2Off, RotateCcw, RotateCw, Trash2 } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { angleOf, clampRect, isAdjusted, MAX_PIXELS, MAX_SIDE, NO_ADJUST, withAngle, type Adjust, type Mark, type Size } from '@tool/shared/edits';
import { largestWith, RATIOS } from './crop';
import { Slider } from './Slider';
import { changeMark, changeShape, commit, commitSketch, currentEdits, pickTool, removeMark, sketch, useEditor, type Brush, type Editing } from './store';
import { present } from './history';

const COLORS = ['#e5322d', '#f59e0b', '#facc15', '#22a55b', '#2563eb', '#9333ea', '#ffffff', '#000000'];

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="panel-section">
      <h2>{title}</h2>
      {children}
    </section>
  );
}

function ColorField({ value, onChange }: { value: string; onChange: (color: string) => void }) {
  return (
    <fieldset className="field">
      <legend>Cor</legend>
      <div className="swatches">
        {COLORS.map((color) => (
          <button key={color} type="button" className="swatch" style={{ background: color }} aria-label={`Cor ${color}`} aria-pressed={color === value.toLowerCase()} onClick={() => onChange(color)} />
        ))}
        <input type="color" aria-label="Outra cor" value={value} onChange={(event) => onChange(event.target.value)} />
      </div>
    </fieldset>
  );
}

function CropPanel({ editing, size }: { editing: Editing; size: Size }) {
  const { crop, draft, ratio } = useEditor();
  const angle = angleOf(draft ?? present(editing.history));
  const [chosen, setChosen] = useState('Livre');
  const choose = (label: string, value: number | null | 'original') => {
    const next = value === 'original' ? size.width / size.height : value;
    setChosen(label);
    useEditor.setState({ ratio: next, crop: next ? clampRect(largestWith(next, size), size) : crop });
  };
  return (
    <>
      <Section title="Cortar">
        <div className="chips" role="group" aria-label="Proporção">
          {RATIOS.map(({ label, value }) => (
            <button key={label} aria-pressed={ratio === null ? label === 'Livre' : label === chosen} onClick={() => choose(label, value)}>
              {label}
            </button>
          ))}
        </div>
        <p className="hint">{crop ? `${crop.width} × ${crop.height} pixels` : 'Arraste sobre a imagem para marcar o que fica.'}</p>
        <div className="row">
          <button className="button" data-kind="primary" disabled={!crop} onClick={() => crop && changeShape({ type: 'crop', rect: crop })}>
            Cortar
          </button>
          <button className="button" disabled={!crop} onClick={() => useEditor.setState({ crop: null })}>
            Limpar
          </button>
        </div>
      </Section>
      <Section title="Girar e espelhar">
        <div className="row">
          <button className="button" aria-label="Girar para a esquerda" title="Girar para a esquerda" onClick={() => changeShape({ type: 'turn', quarters: 3 })}>
            <RotateCcw size={16} />
          </button>
          <button className="button" aria-label="Girar para a direita" title="Girar para a direita" onClick={() => changeShape({ type: 'turn', quarters: 1 })}>
            <RotateCw size={16} />
          </button>
          <button className="button" aria-label="Espelhar na horizontal" title="Espelhar na horizontal" onClick={() => changeShape({ type: 'flip', axis: 'horizontal' })}>
            <FlipVertical2 size={16} />
          </button>
          <button className="button" aria-label="Espelhar na vertical" title="Espelhar na vertical" onClick={() => changeShape({ type: 'flip', axis: 'vertical' })}>
            <FlipHorizontal2 size={16} />
          </button>
        </div>
        <Slider
          label="Endireitar"
          min={-45}
          max={45}
          step={0.5}
          value={angle}
          text={`${angle.toLocaleString('pt-BR')}°`}
          onMove={(value) => {
            useEditor.setState({ crop: null });
            sketch(withAngle(present(editing.history), value, editing.original));
          }}
          onDone={() => commitSketch()}
        />
      </Section>
    </>
  );
}

function NumberField({ label, value, onChange }: { label: string; value: number; onChange: (value: number) => void }) {
  return (
    <label>
      <span>{label}</span>
      <input type="number" min={1} max={MAX_SIDE} value={value || ''} onChange={(event) => onChange(Math.min(MAX_SIDE, Math.max(0, Math.round(event.target.valueAsNumber || 0))))} />
    </label>
  );
}

/** Where the picture stays when there is more or less room around it. */
const PLACES = [0, 0.5, 1].flatMap((y) => [0, 0.5, 1].map((x) => ({ x, y })));
const PLACE_NAMES = ['acima à esquerda', 'acima', 'acima à direita', 'à esquerda', 'no meio', 'à direita', 'abaixo à esquerda', 'abaixo', 'abaixo à direita'];

const isValid = ({ width, height }: Size) => width > 0 && height > 0 && width * height <= MAX_PIXELS;

function SizePanel({ size }: { size: Size }) {
  const [target, setTarget] = useState(size);
  const [locked, setLocked] = useState(true);
  const [room, setRoom] = useState(size);
  const [place, setPlace] = useState(4);
  const [color, setColor] = useState<string | null>(null);
  const { width, height } = size;
  // Undoing or cutting changes the size, and the fields follow it.
  useEffect(() => {
    setTarget({ width, height });
    setRoom({ width, height });
  }, [width, height]);
  const change = (changes: Partial<Size>) => {
    if (!locked) return setTarget({ ...target, ...changes });
    if (changes.width !== undefined) setTarget({ width: changes.width, height: Math.max(changes.width ? 1 : 0, Math.round((changes.width * height) / width)) });
    else if (changes.height !== undefined) setTarget({ height: changes.height, width: Math.max(changes.height ? 1 : 0, Math.round((changes.height * width) / height)) });
  };
  const same = (other: Size) => other.width === width && other.height === height;
  return (
    <>
      <Section title="Redimensionar">
        <div className="pair">
          <NumberField label="Largura" value={target.width} onChange={(value) => change({ width: value })} />
          <NumberField label="Altura" value={target.height} onChange={(value) => change({ height: value })} />
          <button className="icon-button" aria-pressed={locked} aria-label="Manter a proporção" title="Manter a proporção" onClick={() => setLocked(!locked)}>
            {locked ? <Link2 size={16} /> : <Link2Off size={16} />}
          </button>
        </div>
        <div className="chips" role="group" aria-label="Porcentagem">
          {[25, 50, 75, 200].map((percent) => (
            <button key={percent} onClick={() => setTarget({ width: Math.max(1, Math.round((width * percent) / 100)), height: Math.max(1, Math.round((height * percent) / 100)) })}>
              {percent}%
            </button>
          ))}
        </div>
        {!isValid(target) && target.width > 0 && target.height > 0 && <p className="error">O resultado pode ter até 100 megapixels.</p>}
        <button className="button" data-kind="primary" disabled={!isValid(target) || same(target)} onClick={() => changeShape({ type: 'resize', ...target })}>
          Redimensionar
        </button>
      </Section>
      <Section title="Tamanho da tela">
        <p className="hint">Aumenta ou diminui o espaço em volta, sem mudar a imagem.</p>
        <div className="pair">
          <NumberField label="Largura" value={room.width} onChange={(value) => setRoom({ ...room, width: value })} />
          <NumberField label="Altura" value={room.height} onChange={(value) => setRoom({ ...room, height: value })} />
        </div>
        <div className="row">
          <div className="places" role="group" aria-label="Posição da imagem">
            {PLACES.map((_, index) => (
              <button key={index} aria-label={`Imagem ${PLACE_NAMES[index]}`} aria-pressed={index === place} onClick={() => setPlace(index)} />
            ))}
          </div>
          <div>
            <label className="check">
              <input type="checkbox" checked={color === null} onChange={(event) => setColor(event.target.checked ? null : '#ffffff')} />
              <span>Fundo transparente</span>
            </label>
            {color !== null && <input type="color" aria-label="Cor do fundo" value={color} onChange={(event) => setColor(event.target.value)} />}
          </div>
        </div>
        <button
          className="button"
          data-kind="primary"
          disabled={!isValid(room) || same(room)}
          onClick={() => changeShape({ type: 'canvas', ...room, x: Math.round((room.width - width) * PLACES[place]!.x), y: Math.round((room.height - height) * PLACES[place]!.y), color })}
        >
          Mudar a tela
        </button>
      </Section>
    </>
  );
}

const CONTROLS: { key: keyof Adjust; label: string; min: number }[] = [
  { key: 'brightness', label: 'Brilho', min: -100 },
  { key: 'contrast', label: 'Contraste', min: -100 },
  { key: 'saturation', label: 'Saturação', min: -100 },
  { key: 'temperature', label: 'Temperatura', min: -100 },
  { key: 'sharpness', label: 'Nitidez', min: 0 },
  { key: 'blur', label: 'Desfoque', min: 0 },
];

function AdjustPanel() {
  const { adjust } = currentEdits();
  return (
    <Section title="Ajustes">
      {CONTROLS.map(({ key, label, min }) => (
        <Slider key={key} label={label} min={min} max={100} value={adjust[key]} onMove={(value) => sketch({ ...currentEdits(), adjust: { ...currentEdits().adjust, [key]: value } })} onDone={() => commitSketch(`adjust:${key}`)} />
      ))}
      <button className="button" disabled={!isAdjusted(adjust)} onClick={() => commit({ ...currentEdits(), adjust: NO_ADJUST })}>
        Zerar os ajustes
      </button>
    </Section>
  );
}

const MARK_NAMES: Record<Mark['type'], string> = { arrow: 'Seta', box: 'Retângulo', text: 'Texto', number: 'Número', hide: 'Área escondida' };

const HIDE_MODES = [
  { mode: 'blur', label: 'Borrar' },
  { mode: 'cover', label: 'Cobrir' },
] as const;

function HideModes({ value, onChange }: { value: Brush['hide']; onChange: (mode: Brush['hide']) => void }) {
  return (
    <>
      <div className="segments" role="group" aria-label="Como esconder">
        {HIDE_MODES.map(({ mode, label }) => (
          <button key={mode} aria-pressed={mode === value} onClick={() => onChange(mode)}>
            {label}
          </button>
        ))}
      </div>
      <p className="hint">Os pixels da área são destruídos no arquivo salvo. Para senhas e documentos, cubra: não sobra nem a cor do que havia.</p>
    </>
  );
}

/** What can change in the mark that is selected. */
function MarkPanel({ mark, size }: { mark: Mark; size: Size }) {
  const longest = Math.max(size.width, size.height);
  const change = (changes: Partial<Mark>, group?: string) => commit(changeMark(currentEdits(), mark.id, (before) => ({ ...before, ...changes }) as Mark), group && `${group}:${mark.id}`);
  const isLetters = mark.type === 'text' || mark.type === 'number';
  const field = isLetters ? 'size' : 'width';
  const value = isLetters ? mark.size : mark.type === 'arrow' || mark.type === 'box' ? mark.width : null;
  const most = Math.ceil(longest * (isLetters ? 0.2 : 0.05));
  return (
    <Section title={MARK_NAMES[mark.type]}>
      {mark.type === 'hide' && <HideModes value={mark.mode} onChange={(mode) => change({ mode })} />}
      {(mark.type !== 'hide' || mark.mode === 'cover') && <ColorField value={mark.color} onChange={(color) => (change({ color }, 'color'), mark.type !== 'hide' && useEditor.setState(({ brush }) => ({ brush: { ...brush, color } })))} />}
      {mark.type === 'text' && (
        <label className="field">
          <span>Texto</span>
          <textarea rows={3} value={mark.text} maxLength={5000} onChange={(event) => change({ text: event.target.value }, 'text')} />
        </label>
      )}
      {mark.type === 'number' && (
        <label className="field">
          <span>Número</span>
          <input type="number" min={0} max={9999} value={mark.value} onChange={(event) => change({ value: Math.min(9999, Math.max(0, Math.round(event.target.valueAsNumber || 0))) }, 'value')} />
        </label>
      )}
      {value !== null && (
        <Slider
          label={isLetters ? 'Tamanho' : 'Espessura'}
          min={1}
          max={Math.max(most, Math.ceil(value))}
          value={Math.round(value)}
          onMove={(next) => sketch(changeMark(currentEdits(), mark.id, (before) => ({ ...before, [field]: Math.max(1, next) }) as Mark))}
          onDone={() => {
            const now = currentEdits().marks.find(({ id }) => id === mark.id);
            // The next ones come out alike.
            if (now && field in now) useEditor.setState(({ brush }) => ({ brush: { ...brush, weight: ((now as unknown as Record<string, number>)[field]! * 1000) / longest / (mark.type === 'text' ? 6 : mark.type === 'number' ? 5 : 1) } }));
            commitSketch(`${field}:${mark.id}`);
          }}
        />
      )}
      <button className="button" data-kind="danger" onClick={() => removeMark(mark.id)}>
        <Trash2 size={15} aria-hidden /> Apagar
      </button>
    </Section>
  );
}

const HELP: Partial<Record<string, string>> = {
  arrow: 'Arraste sobre a imagem, do começo até a ponta.',
  box: 'Arraste sobre a imagem para marcar a área.',
  text: 'Clique onde o texto deve ficar e escreva.',
  number: 'Clique em cada lugar. A contagem é automática.',
  hide: 'Arraste sobre o que deve sumir.',
};

export function Panel({ editing, size }: { editing: Editing; size: Size }) {
  const { tool, selected, brush } = useEditor();
  const mark = currentEdits().marks.find(({ id }) => id === selected);
  const setBrush = (changes: Partial<Brush>) => useEditor.setState({ brush: { ...brush, ...changes } });
  if (tool === 'crop') return <CropPanel editing={editing} size={size} />;
  if (tool === 'size') return <SizePanel size={size} />;
  if (tool === 'adjust') return <AdjustPanel />;
  if (mark) return <MarkPanel key={mark.id} mark={mark} size={size} />;
  if (tool === 'select')
    return (
      <Section title="Imagem">
        <p className="hint">
          Original de {editing.original.width} × {editing.original.height}. Agora, {size.width} × {size.height}.
        </p>
        <p className="hint">Clique em uma marca para mudar ou mover. As edições são guardadas a cada mudança, e a original não muda.</p>
        <button className="button" onClick={() => pickTool('crop')}>
          Cortar e girar
        </button>
        <button className="button" onClick={() => pickTool('adjust')}>
          Ajustar as cores
        </button>
      </Section>
    );
  return (
    <Section title={MARK_NAMES[tool]}>
      <p className="hint">{HELP[tool]}</p>
      {tool === 'hide' ? <HideModes value={brush.hide} onChange={(hide) => setBrush({ hide })} /> : <ColorField value={brush.color} onChange={(color) => setBrush({ color })} />}
    </Section>
  );
}
