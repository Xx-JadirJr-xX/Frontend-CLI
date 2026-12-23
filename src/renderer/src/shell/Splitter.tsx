import { useRef, type KeyboardEvent, type PointerEvent } from 'react';

interface Props {
  label: string;
  /** Width in pixels of the area this line resizes. */
  value: number;
  min: number;
  max: number;
  /** Where that area is, seen from the line. */
  side: 'left' | 'right';
  /** Width the area on the other side of the line never goes below. */
  keep: number;
  onChange: (value: number) => void;
  /** Double-click or Enter. */
  onReset: () => void;
}

const STEP = 24;

/** The line between two areas. Dragged with the pointer or moved with the arrow keys. */
export function Splitter({ label, value, min, max, side, keep, onChange, onReset }: Props) {
  const line = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; value: number; limit: number } | null>(null);
  const direction = side === 'left' ? 1 : -1;

  /** What is on the screen can be narrower than the saved width, and the other side has to keep some room. */
  const measure = () => {
    const width = (element: Element | null) => Math.round(element?.getBoundingClientRect().width ?? 0);
    const [before, after] = [width(line.current!.previousElementSibling), width(line.current!.nextElementSibling)];
    const [area, neighbour] = side === 'left' ? [before, after] : [after, before];
    return { value: area, limit: area + Math.max(0, neighbour - keep) };
  };
  const move = (next: number, limit: number) => onChange(Math.round(Math.max(min, Math.min(max, limit, next))));

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { x: event.clientX, ...measure() };
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (drag.current) move(drag.current.value + (event.clientX - drag.current.x) * direction, drag.current.limit);
  };
  const stop = () => (drag.current = null);
  const onKeyDown = (event: KeyboardEvent) => {
    const now = measure();
    if (event.key === 'ArrowLeft') move(now.value - STEP * direction, now.limit);
    else if (event.key === 'ArrowRight') move(now.value + STEP * direction, now.limit);
    else if (event.key === 'Enter') onReset();
    else return;
    event.preventDefault();
  };

  return (
    <div
      ref={line}
      className="splitter"
      role="separator"
      aria-orientation="vertical"
      aria-label={label}
      aria-valuenow={value}
      aria-valuemin={min}
      aria-valuemax={max}
      tabIndex={0}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={stop}
      onPointerCancel={stop}
      onLostPointerCapture={stop}
      onDoubleClick={onReset}
      onKeyDown={onKeyDown}
    />
  );
}
