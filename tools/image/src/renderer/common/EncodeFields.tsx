import { useId } from 'react';
import { FORMATS, forFormat, OUTPUT_FORMATS, type EncodeOptions, type OutputFormat } from '@tool/shared/convert';

interface Props {
  options: EncodeOptions;
  onChange: (changes: Partial<EncodeOptions>) => void;
}

/** What the box without loss says in each format that has it. */
const LOSSLESS: Partial<Record<OutputFormat, string>> = {
  png: 'Todas as cores. Sem marcar, o arquivo tem até 256 e fica bem menor',
  webp: 'Sem perda. O arquivo fica maior, e cada pixel igual ao original',
};

/** How the file is written. The same choices in the converter and in the editor. */
export function EncodeFields({ options, onChange }: Props) {
  const { format, quality, lossless, keepDetails, background } = options;
  // Two of these can be on the page, and the buttons of one must not turn off those of the other.
  const group = useId();
  const canBeLossless = FORMATS[format].lossless === 'optional';
  return (
    <>
      <fieldset className="field">
        <legend>Formato</legend>
        <div className="segments">
          {OUTPUT_FORMATS.map((id) => (
            <label key={id}>
              <input type="radio" name={group} checked={id === format} onChange={() => onChange(forFormat(id))} />
              <span>{FORMATS[id].label}</span>
            </label>
          ))}
        </div>
      </fieldset>
      {canBeLossless && (
        <label className="check">
          <input type="checkbox" checked={lossless} onChange={(event) => onChange({ lossless: event.target.checked })} />
          <span>{LOSSLESS[format]}</span>
        </label>
      )}
      {!(canBeLossless && lossless) && (
        <label className="field">
          <span className="field-name">
            Qualidade <b>{quality}</b>
          </span>
          <input type="range" min={1} max={100} value={quality} onChange={(event) => onChange({ quality: event.target.valueAsNumber })} />
        </label>
      )}
      {format === 'jpeg' && (
        <label className="field-line">
          <span>Fundo das áreas transparentes</span>
          <input type="color" value={background} onChange={(event) => onChange({ background: event.target.value })} />
        </label>
      )}
      <label className="check">
        <input type="checkbox" checked={keepDetails} onChange={(event) => onChange({ keepDetails: event.target.checked })} />
        <span>
          Manter os dados da foto
          <small>Data, câmera, autoria e o local onde ela foi tirada</small>
        </span>
      </label>
    </>
  );
}
