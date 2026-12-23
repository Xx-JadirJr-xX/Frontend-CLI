import { ImagePlus, LoaderCircle, Plus, Sparkles, X } from 'lucide-react';
import { useEffect, useRef, type FormEvent } from 'react';
import { attempt } from '@platform/renderer/notices';
import { GRIDS, MAX_COLORS, MAX_VARIATIONS, STYLES, type DrawingStyle } from '@tool/shared/drawing';
import { AiPicker, useAi } from '../AiPicker';
import { changeRequest, useDraft } from '../draft';
import { bringFiles, createDrawings, useApp } from '../store';

/** What to draw, and how. */
export function CreateForm() {
  const { request } = useDraft();
  const { image, working, createError } = useApp();
  const ai = useAi();
  const field = useRef<HTMLTextAreaElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  useEffect(() => field.current?.focus(), []);
  const { description, style, grid, colors, variations, like } = request;
  const ready = Boolean(ai && description.trim() && !working);
  const submit = (event?: FormEvent) => {
    event?.preventDefault();
    if (ready) void createDrawings({ ...request, description: description.trim(), image: image && { id: image.id, name: image.name } }, ai!);
  };
  const setColor = (index: number, color: string) => changeRequest({ colors: colors.map((known, at) => (at === index ? color : known)) });

  return (
    <form className="create-form" aria-label="Novo desenho" onSubmit={submit}>
      <label className="field">
        <span>O que desenhar</span>
        <textarea
          ref={field}
          rows={4}
          maxLength={4000}
          placeholder="Uma casa com chaminé e fumaça"
          value={description}
          onChange={(event) => changeRequest({ description: event.target.value })}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && event.ctrlKey) submit();
          }}
        />
      </label>

      <fieldset className="styles">
        <legend>Estilo</legend>
        {(Object.keys(STYLES) as DrawingStyle[]).map((id) => (
          <label key={id} title={STYLES[id].hint}>
            <input type="radio" name="style" checked={style === id} onChange={() => changeRequest({ style: id })} />
            <StyleSample style={id} />
            {STYLES[id].name}
          </label>
        ))}
      </fieldset>

      <div className="field-row">
        <label className="field">
          <span>Grade</span>
          <select value={grid} onChange={(event) => changeRequest({ grid: Number(event.target.value) })}>
            {GRIDS.map((size) => (
              <option key={size} value={size}>
                {size} × {size}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Variações</span>
          <select value={variations} onChange={(event) => changeRequest({ variations: Number(event.target.value) })}>
            {Array.from({ length: MAX_VARIATIONS }, (_, index) => (
              <option key={index}>{index + 1}</option>
            ))}
          </select>
        </label>
      </div>

      <div className="field" role="group" aria-label="Cores">
        <span>Cores</span>
        <div className="color-list">
          {colors.map((color, index) => (
            <span key={index} className="color-chip">
              <input type="color" aria-label={`Cor ${index + 1}`} value={color} onChange={(event) => setColor(index, event.target.value)} />
              <button type="button" className="icon-button" aria-label={`Tirar a cor ${index + 1}`} onClick={() => changeRequest({ colors: colors.filter((_, at) => at !== index) })}>
                <X size={13} />
              </button>
            </span>
          ))}
          {colors.length < MAX_COLORS && (
            <button type="button" className="button" onClick={() => changeRequest({ colors: [...colors, ['#4353c4', '#f0b45a', '#23713f', '#b3302f', '#1c2029'][colors.length]!] })}>
              <Plus size={14} /> Cor
            </button>
          )}
        </div>
        {!colors.length && <small className="hint">{style === 'free' ? 'A IA escolhe.' : 'A cor do texto da página (currentColor).'}</small>}
      </div>

      <div className="field" role="group" aria-label="Referência">
        <span>Referência</span>
        {image && (
          <span className="reference">
            {image.preview && <img src={image.preview} alt="" />}
            <span className="ellipsis">{image.name}</span>
            <button type="button" className="icon-button" aria-label="Tirar a imagem" onClick={() => useApp.setState({ image: null })}>
              <X size={14} />
            </button>
          </span>
        )}
        {like && (
          <span className="reference">
            <span className="ellipsis">No estilo de “{like.name}”</span>
            <button type="button" className="icon-button" aria-label="Não seguir esse estilo" onClick={() => changeRequest({ like: null })}>
              <X size={14} />
            </button>
          </span>
        )}
        {!image && (
          <button type="button" className="button" onClick={() => picker.current?.click()}>
            <ImagePlus size={15} /> Imagem para redesenhar
          </button>
        )}
        <input
          ref={picker}
          hidden
          type="file"
          data-testid="reference-file"
          accept="image/png,image/jpeg,image/gif,image/webp"
          onChange={(event) => {
            attempt(bringFiles([...(event.target.files ?? [])]));
            event.target.value = '';
          }}
        />
      </div>

      <AiPicker disabled={Boolean(working)} />
      {createError && (
        <p className="error" role="alert">
          {createError}
        </p>
      )}
      <button className="button" data-kind="primary" disabled={!ready} title="Ctrl+Enter">
        {working ? <LoaderCircle size={15} className="spin" /> : <Sparkles size={15} />} {working ? 'Desenhando…' : 'Criar'}
      </button>
    </form>
  );
}

/** The same picture in each of the styles. */
function StyleSample({ style }: { style: DrawingStyle }) {
  const line = { fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;
  return (
    <svg viewBox="0 0 24 24" width="28" height="28" aria-hidden="true">
      {style === 'line' && <path {...line} d="M3 11 12 3l9 8M5 9.5V21h14V9.5M10 21v-6h4v6" />}
      {style === 'solid' && <path fill="currentColor" fillRule="evenodd" d="M12 2 2 11h3v10h14V11h3zM10 21v-6h4v6z" />}
      {style === 'duotone' && (
        <>
          <path fill="currentColor" opacity="0.35" d="M5 9h14v12H5z" />
          <path fill="currentColor" d="M12 2 2 11h20zM10 15h4v6h-4z" />
        </>
      )}
      {style === 'free' && (
        <>
          <path fill="#f0b45a" d="M5 10h14v11H5z" />
          <path fill="#c8553d" d="M12 2 2 11h20z" />
          <path fill="#4353c4" d="M10 15h4v6h-4z" />
        </>
      )}
    </svg>
  );
}
