import { Download, FolderOpen, LoaderCircle } from 'lucide-react';
import { useMemo, useState } from 'react';
import { CodeBlock } from '@platform/renderer/code/Code';
import { attempt } from '@platform/renderer/notices';
import { CopyButton } from '@platform/renderer/ui/CopyButton';
import { MAX_NAME } from '@tool/shared/drawing';
import { ICON_SET_IDS, ICON_SETS, iconFiles, type IconOptions, type IconSetId } from '@tool/shared/icon-sets';
import { usesInk } from '@tool/shared/svg/colors';
import { composeIcon, fit, imageOf, type IconLook } from '@tool/shared/svg/compose';
import { componentName, toReact } from '@tool/shared/svg/react';
import type { SvgElement } from '@tool/shared/svg/read';
import type { OpenDrawing } from '../store';
import { BrokenCode } from './AdjustTab';

const PNG_WIDTHS = [64, 128, 256, 512, 1024, 2048];
const MAX_SIDE = 4096;

export function ExportTab({ drawing: { id, name }, svg, root, broken }: { drawing: OpenDrawing; svg: string; root: SvgElement; broken: boolean }) {
  const [saved, setSaved] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [ink, setInk] = useState('#1c2029');
  const hasInk = useMemo(() => usesInk(root), [root]);
  const title = name.trim() || 'Sem nome';
  /** One at a time: each opens a window of the system. */
  const run = (what: string, action: () => Promise<string | null>) => {
    setBusy(what);
    setSaved(null);
    attempt(
      action()
        .then((result) => result && setSaved(result))
        .finally(() => setBusy(null)),
    );
  };
  const button = (what: string, label: string, action: () => Promise<string | null>, disabled = false) => (
    <button className="button" disabled={busy !== null || disabled} onClick={() => run(what, action)}>
      {busy === what ? <LoaderCircle size={15} className="spin" /> : <Download size={15} />} {label}
    </button>
  );
  return (
    <>
      {broken && <BrokenCode id={id} />}
      {saved && (
        <p className="notice-box" role="status">
          Salvo: <b>{saved}</b>
          <button className="button" onClick={() => attempt(window.app.showExport())}>
            <FolderOpen size={15} /> Mostrar na pasta
          </button>
        </p>
      )}
      {hasInk && (
        <label className="slider">
          <span>Cor do texto nas imagens</span>
          <input type="color" aria-label="Cor do texto nas imagens" value={ink} onChange={(event) => setInk(event.target.value)} />
        </label>
      )}
      <section>
        <h2>SVG</h2>
        <div className="actions">
          {button('svg', 'Salvar SVG…', () => window.app.exportSvg(title, svg))}
          <CopyButton text={svg} label="Copiar o SVG" />
        </div>
      </section>
      <ReactSection title={title} root={root} save={(file) => button('react', 'Salvar componente…', () => window.app.exportReact(file, svg))} />
      <PngSection root={root} save={(options) => button('png', 'Salvar PNG…', () => window.app.exportPng(title, svg, { ...options, ink }), !(options.width >= 1 && options.width <= MAX_SIDE))} />
      <IconsSection title={title} root={root} ink={ink} save={(sets, options) => button('icons', 'Exportar ícones…', () => window.app.exportIcons(title, svg, sets, options), !sets.length || !options.name.trim())} />
    </>
  );
}

function ReactSection({ title, root, save }: { title: string; root: SvgElement; save: (file: { name: string; typescript: boolean }) => React.ReactNode }) {
  const [typescript, setTypescript] = useState(true);
  const name = componentName(title);
  const code = useMemo(() => toReact(root, { name, typescript }), [root, name, typescript]);
  return (
    <section>
      <h2>Componente React</h2>
      <p className="hint">
        <code>{`<${name} size={24} />`}</code>
      </p>
      <label className="check">
        <input type="checkbox" checked={typescript} onChange={(event) => setTypescript(event.target.checked)} /> Com tipos do TypeScript
      </label>
      <div className="actions">
        {save({ name, typescript })}
        <CopyButton text={code} label="Copiar o componente" />
      </div>
      <details>
        <summary>Ver o código</summary>
        <CodeBlock code={code} name={typescript ? 'tsx' : 'jsx'} />
      </details>
    </section>
  );
}

function PngSection({ root, save }: { root: SvgElement; save: (options: { width: number; background: string | null }) => React.ReactNode }) {
  const [width, setWidth] = useState(512);
  const [filled, setFilled] = useState(false);
  const [color, setColor] = useState('#ffffff');
  const size = fit(root, width || 1);
  return (
    <section>
      <h2>PNG</h2>
      <label className="slider">
        <span>Largura</span>
        <input type="number" aria-label="Largura do PNG" min={1} max={MAX_SIDE} list="png-widths" value={Number.isNaN(width) ? '' : width} onChange={(event) => setWidth(Math.round(event.target.valueAsNumber))} />
        <output>× {size.height} px</output>
        <datalist id="png-widths">
          {PNG_WIDTHS.map((option) => (
            <option key={option} value={option} />
          ))}
        </datalist>
      </label>
      {!(width >= 1 && width <= MAX_SIDE) && <p className="error">Escolha uma largura de 1 a {MAX_SIDE}.</p>}
      <div className="slider">
        <label className="check">
          <input type="checkbox" checked={filled} onChange={(event) => setFilled(event.target.checked)} /> Com fundo
        </label>
        {filled && <input type="color" aria-label="Cor do fundo do PNG" value={color} onChange={(event) => setColor(event.target.value)} />}
      </div>
      <div className="actions">{save({ width, background: filled ? color : null })}</div>
    </section>
  );
}

function IconsSection({ title, root, ink, save }: { title: string; root: SvgElement; ink: string; save: (sets: IconSetId[], options: IconOptions) => React.ReactNode }) {
  const [sets, setSets] = useState<IconSetId[]>(['windows']);
  const [app, setApp] = useState<string | null>(null);
  const [background, setBackground] = useState('#ffffff');
  const [transparent, setTransparent] = useState(true);
  const [percent, setPercent] = useState(100);
  const name = app ?? title;
  const options: IconOptions = { name: name.trim(), background, transparent, scale: percent / 100, ink };
  return (
    <section>
      <h2>Conjuntos de ícone</h2>
      <div className="set-list">
        {ICON_SET_IDS.map((id) => (
          <label key={id} className="check">
            <input type="checkbox" checked={sets.includes(id)} onChange={(event) => setSets(ICON_SET_IDS.filter((item) => (item === id ? event.target.checked : sets.includes(item))))} />
            <span>
              {ICON_SETS[id].name}
              <small>{ICON_SETS[id].summary}</small>
            </span>
          </label>
        ))}
      </div>
      <IconPreviews sets={sets} options={options} root={root} />
      {sets.includes('web') && (
        <label className="field">
          <span>Nome do aplicativo</span>
          <input maxLength={MAX_NAME} value={name} onChange={(event) => setApp(event.target.value)} />
        </label>
      )}
      <label className="slider">
        <span>Fundo</span>
        <input type="color" aria-label="Cor do fundo dos ícones" value={background} onChange={(event) => setBackground(event.target.value)} />
      </label>
      <label className="check">
        <input type="checkbox" checked={transparent} onChange={(event) => setTransparent(event.target.checked)} />
        <span>
          Sem fundo onde o sistema aceita
          <small>Windows e web. iOS e Android sempre levam o fundo</small>
        </span>
      </label>
      <label className="slider">
        <span>Desenho</span>
        <input type="range" aria-label="Tamanho do desenho no ícone" min={50} max={170} step={5} value={percent} onChange={(event) => setPercent(event.target.valueAsNumber)} />
        <output>{percent}%</output>
      </label>
      {percent > 100 && <p className="hint">Acima de 100%, as pontas do desenho podem ser cortadas no Android e no ícone mascarável.</p>}
      <div className="actions">{save(sets, options)}</div>
    </section>
  );
}

/** The part of the adaptive icon of Android that is seen: 72 of 108. */
const ADAPTIVE_VIEW = 72 / 108;

/** How each system shows it, with its own cut. */
function IconPreviews({ sets, options, root }: { sets: IconSetId[]; options: IconOptions; root: SvgElement }) {
  const samples = sets.flatMap((set): { label: string; look: IconLook; corner: string; zoom?: number }[] => {
    const look = (path: string) => (iconFiles(set, options).find((file) => file.path.endsWith(path)) as { look: IconLook }).look;
    if (set === 'windows') return [{ label: 'Windows', look: look('icon.ico'), corner: '0' }];
    if (set === 'ios') return [{ label: 'iOS', look: look('AppIcon-1024.png'), corner: '22.5%' }];
    if (set === 'web') return [{ label: 'Navegador', look: look('icon.svg'), corner: '0' }, { label: 'Mascarável', look: look('icon-maskable-512.png'), corner: '50%' }];
    return [{ label: 'Android', look: { ...look('mdpi/ic_launcher_foreground.png'), background: options.background }, corner: '50%', zoom: 1 / ADAPTIVE_VIEW }];
  });
  return (
    <div className="icon-previews">
      {samples.map(({ label, look, corner, zoom = 1 }) => (
        <figure key={label}>
          <span className="paper" style={{ borderRadius: corner }}>
            <img src={imageOf(composeIcon(root, 64 * zoom, look))} width={64 * zoom} height={64 * zoom} alt={`Ícone no ${label}`} />
          </span>
          <figcaption>{label}</figcaption>
        </figure>
      ))}
    </div>
  );
}
