import { useEffect, useRef } from 'react';

interface Props {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  /** What is shown beside the name. */
  text?: string;
  /** As it moves. */
  onMove: (value: number) => void;
  /** When it stops, by mouse or by keyboard. */
  onDone: () => void;
}

/** Shows each value as it passes, and becomes one step to undo when it stops. A double click brings it to 0. */
export function Slider({ label, value, min, max, step = 1, text = String(value), onMove, onDone }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const done = useRef(onDone);
  done.current = onDone;
  useEffect(() => {
    const element = input.current!;
    // React calls `onChange` for every value. The browser only does it at the end.
    const listener = () => done.current();
    element.addEventListener('change', listener);
    return () => element.removeEventListener('change', listener);
  }, []);
  return (
    <label className="field">
      <span className="field-name">
        {label} <b>{text}</b>
      </span>
      <input
        ref={input}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(event) => onMove(event.target.valueAsNumber)}
        onDoubleClick={() => {
          onMove(0);
          done.current();
        }}
      />
    </label>
  );
}
