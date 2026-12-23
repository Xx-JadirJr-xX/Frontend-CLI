import { AUDIO_FORMATS, FRAME_RATES, hasSizeLimit, isAudioFormat, PRESETS, QUALITIES, RESOLUTIONS, VIDEO_FORMATS, type ConversionSettings, type Format, type Quality } from '@tool/shared/convert';
import { useVideo } from '../state';
import { CUSTOM, type useChoice } from './choices';

export const FORMAT_NAMES: Record<Format, string> = { mp4: 'MP4', mov: 'MOV', mkv: 'MKV', webm: 'WebM', gif: 'GIF', mp3: 'MP3', m4a: 'M4A', wav: 'WAV, sem perda' };
export const QUALITY_NAMES: Record<Quality, string> = { high: 'Alta', medium: 'Média', low: 'Baixa' };
const number = (value: string) => (value === '' ? null : Number(value));

export function HardwareField({ checked, onChange }: { checked: boolean; onChange: (checked: boolean) => void }) {
  const hardware = useVideo((state) => state.hardware);
  return (
    <label className="check">
      <input type="checkbox" checked={checked && hardware !== null} disabled={hardware === null} onChange={(event) => onChange(event.target.checked)} />
      <span>
        Usar a placa de vídeo{hardware && ` ${hardware}`}
        <small>{hardware === null ? 'Nenhuma placa deste computador consegue. O processador faz.' : 'Bem mais rápido. O arquivo pode ficar um pouco maior.'}</small>
      </span>
    </label>
  );
}

/** What the videos are turned into: something ready, or each thing by hand. */
export function ConvertOptions({ preset, settings, choose }: ReturnType<typeof useChoice>) {
  const change = (changes: Partial<ConversionSettings>) => choose({ preset: CUSTOM, settings: { ...settings, ...changes } });
  const { format } = settings;
  const sound = isAudioFormat(format);
  return (
    <>
      <fieldset className="presets">
        <legend>Destino</legend>
        {PRESETS.map(({ id, name, summary, settings: ready }) => (
          <label key={id}>
            <input type="radio" name="preset" checked={preset === id} onChange={() => choose({ preset: id, settings: { ...ready, hardware: settings.hardware } })} />
            <span>
              {name}
              <small>{summary}</small>
            </span>
          </label>
        ))}
        <label>
          <input type="radio" name="preset" checked={preset === CUSTOM} onChange={() => choose({ preset: CUSTOM, settings })} />
          <span>
            Do meu jeito
            <small>Formato, tamanho e qualidade</small>
          </span>
        </label>
      </fieldset>
      {preset === CUSTOM && (
        <div className="fields" role="group" aria-label="Ajustes">
          <label>
            Formato
            <select value={format} onChange={(event) => change({ format: event.target.value as Format })}>
              <optgroup label="Vídeo">
                {VIDEO_FORMATS.map((value) => (
                  <option key={value} value={value}>
                    {FORMAT_NAMES[value]}
                  </option>
                ))}
              </optgroup>
              <optgroup label="Só o som">
                {AUDIO_FORMATS.map((value) => (
                  <option key={value} value={value}>
                    {FORMAT_NAMES[value]}
                  </option>
                ))}
              </optgroup>
            </select>
          </label>
          {!sound && (
            <>
              {format !== 'webm' && format !== 'gif' && (
                <label>
                  Codificação
                  <select value={settings.codec} onChange={(event) => change({ codec: event.target.value as ConversionSettings['codec'] })}>
                    <option value="h264">H.264, abre em tudo</option>
                    <option value="h265">H.265, arquivo menor</option>
                  </select>
                </label>
              )}
              <label>
                Resolução
                <select value={settings.resolution ?? ''} onChange={(event) => change({ resolution: number(event.target.value) })}>
                  <option value="">A mesma</option>
                  {RESOLUTIONS.map((value) => (
                    <option key={value} value={value}>
                      Até {value}p
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Quadros por segundo
                <select value={settings.fps ?? ''} onChange={(event) => change({ fps: number(event.target.value) })}>
                  <option value="">Os mesmos</option>
                  {FRAME_RATES.map((value) => (
                    <option key={value} value={value}>
                      Até {value}
                    </option>
                  ))}
                </select>
              </label>
              {format !== 'gif' && (
                <label>
                  Qualidade
                  <select value={settings.quality} onChange={(event) => change({ quality: event.target.value as Quality })}>
                    {QUALITIES.map((value) => (
                      <option key={value} value={value}>
                        {QUALITY_NAMES[value]}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {hasSizeLimit(format) && (
                <label>
                  Tamanho máximo, em MB
                  <input type="number" min={1} max={100_000} placeholder="Sem limite" value={settings.maxSize ?? ''} onChange={(event) => change({ maxSize: event.target.value === '' ? null : Math.max(0.1, Number(event.target.value)) })} />
                </label>
              )}
              {format !== 'gif' && (
                <label className="check">
                  <input type="checkbox" checked={settings.sound} onChange={(event) => change({ sound: event.target.checked })} />
                  <span>Manter o som</span>
                </label>
              )}
            </>
          )}
        </div>
      )}
      {!sound && format !== 'gif' && format !== 'webm' && <HardwareField checked={settings.hardware} onChange={(hardware) => choose({ preset, settings: { ...settings, hardware } })} />}
    </>
  );
}
