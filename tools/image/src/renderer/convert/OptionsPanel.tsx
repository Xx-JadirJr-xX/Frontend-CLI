import { FolderOpen } from 'lucide-react';
import { useId } from 'react';
import { attempt } from '@platform/renderer/notices';
import { FORMATS, type ConvertOptions } from '@tool/shared/convert';
import { fileName, withoutExtension } from '@tool/shared/naming';
import { EncodeFields } from '../common/EncodeFields';
import { formatBytes, formatChange, plural } from '../common/format';
import { cancel, changeChoices, convertAll, pickDestination, useConverter } from './store';

const toLimit = (text: string): number | null => {
  const value = Math.round(Number(text));
  return value > 0 ? Math.min(value, 65_535) : null;
};

function SizeField({ label, value, onChange }: { label: string; value: number | null; onChange: (value: number | null) => void }) {
  return (
    <label>
      <span>{label}</span>
      <input type="number" min={1} max={65535} placeholder="livre" value={value ?? ''} onChange={(event) => onChange(toLimit(event.target.value))} />
    </label>
  );
}

function Summary() {
  const { rows, running, last } = useConverter();
  if (running) {
    const finished = rows.filter(({ status }) => status.state === 'done' || status.state === 'failed').length;
    return (
      <div className="summary" role="status">
        <p>
          Convertendo {finished + 1 > rows.length ? rows.length : finished + 1} de {rows.length}
        </p>
        <progress max={rows.length} value={finished} />
      </div>
    );
  }
  if (!last) return null;
  return (
    <div className="summary" role="status">
      <p>
        <b>{last.cancelled ? 'Conversão cancelada.' : 'Pronto.'}</b> {plural(last.done, 'imagem convertida', 'imagens convertidas')}
        {last.done > 0 && `: ${formatBytes(last.before)} viraram ${formatBytes(last.after)}, ${formatChange(last.before, last.after)}`}.
      </p>
      {last.failed > 0 && <p className="error">{plural(last.failed, 'não pôde ser convertida', 'não puderam ser convertidas')}. O motivo está na lista.</p>}
    </div>
  );
}

export function OptionsPanel() {
  const { rows, options, output, destination, running } = useConverter();
  const nameField = useId();
  const change = (changes: Partial<ConvertOptions>) => changeChoices({ options: changes });
  const sample = fileName(output.name, { nome: withoutExtension(rows[0]?.name ?? 'foto.png'), largura: options.maxWidth ?? 1920, altura: options.maxHeight ?? 1080, n: 1 });
  return (
    <aside className="side" aria-label="Opções da conversão">
      <fieldset className="side-fields" disabled={running}>
        <EncodeFields options={options} onChange={change} />
        <fieldset className="field">
          <legend>Tamanho máximo, em pixels</legend>
          <div className="pair">
            <SizeField label="Largura" value={options.maxWidth} onChange={(maxWidth) => change({ maxWidth })} />
            <SizeField label="Altura" value={options.maxHeight} onChange={(maxHeight) => change({ maxHeight })} />
          </div>
          <small>A proporção é mantida, e nada é aumentado.</small>
        </fieldset>
        <div className="field">
          <label htmlFor={nameField}>Nome dos arquivos</label>
          <input id={nameField} aria-describedby={`${nameField}-help`} type="text" value={output.name} maxLength={200} spellCheck={false} onChange={(event) => changeChoices({ output: { name: event.target.value } })} />
          <small id={`${nameField}-help`}>
            Exemplo: {sample}.{FORMATS[options.format].extension}. Use {'{nome}'}, {'{largura}'}, {'{altura}'} e {'{n}'}.
          </small>
        </div>
        <fieldset className="field">
          <legend>Gravar em</legend>
          <label className="check">
            <input type="radio" name="place" checked={output.place === 'folder'} onChange={() => changeChoices({ output: { place: 'folder' } })} />
            <span>Uma pasta{destination && `: ${destination}`}</span>
          </label>
          <label className="check">
            <input type="radio" name="place" checked={output.place === 'beside'} onChange={() => changeChoices({ output: { place: 'beside' } })} />
            <span>Junto de cada original</span>
          </label>
          {output.place === 'folder' && (
            <button className="button" type="button" onClick={() => attempt(pickDestination())}>
              <FolderOpen size={15} aria-hidden /> {destination ? 'Trocar a pasta' : 'Escolher a pasta'}
            </button>
          )}
          <small>As originais não mudam. Se o nome já existir, o novo arquivo ganha um número.</small>
        </fieldset>
      </fieldset>
      <footer>
        <Summary />
        {running ? (
          <button className="button" onClick={cancel}>
            Cancelar
          </button>
        ) : (
          <button className="button" data-kind="primary" disabled={!rows.length} onClick={() => attempt(convertAll())}>
            {rows.length ? `Converter ${plural(rows.length, 'imagem', 'imagens')}` : 'Converter'}
          </button>
        )}
      </footer>
    </aside>
  );
}
