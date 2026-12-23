import { useState, type ReactNode } from 'react';
import { formatMoment, readMoment } from '../format';

/** A number that is dragged. `text` is how it reads. Not an `output`: the label would be of it, and not of the slider. */
export function Slider({ label, value, min, max, step, text, onChange, onReset }: { label: string; value: number; min: number; max: number; step: number; text: string; onChange: (value: number) => void; onReset: () => void }) {
  return (
    <label className="slider">
      <span>
        {label} <b>{text}</b>
      </span>
      <input type="range" min={min} max={max} step={step} value={value} aria-valuetext={text} title="Clique duas vezes para voltar ao normal" onChange={(event) => onChange(Number(event.target.value))} onDoubleClick={onReset} />
    </label>
  );
}

/** A moment, typed as `1:15,5`. What is not a time goes back to what it was. */
export function MomentField({ label, value, onChange }: { label: string; value: number; onChange: (seconds: number) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    const seconds = draft === null ? null : readMoment(draft);
    if (seconds !== null) onChange(seconds);
    setDraft(null);
  };
  return (
    <label>
      {label}
      <input
        value={draft ?? formatMoment(value)}
        inputMode="decimal"
        onChange={(event) => setDraft(event.target.value)}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === 'Enter') commit();
          if (event.key === 'Escape') setDraft(null);
        }}
      />
    </label>
  );
}

export function Check({ checked, onChange, children }: { checked: boolean; onChange: (checked: boolean) => void; children: ReactNode }) {
  return (
    <label className="check">
      <input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} />
      <span>{children}</span>
    </label>
  );
}
