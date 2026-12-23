import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import type { Rect, Severity } from '@tool/shared/model';

export interface Mark {
  key: string;
  number: number;
  rect: Rect;
  severity: Severity;
  label: string;
}

interface Props {
  src: string;
  alt: string;
  marks: Mark[];
  selected: string | null;
  onSelect: (key: string) => void;
  /** Drawn over the picture, in its own measures. */
  ignored?: Rect[];
  /** One pixel for each pixel, in place of fitting. */
  real?: boolean;
  /** While set, dragging marks an area. */
  onArea?: (area: Rect) => void;
  children?: ReactNode;
}

/** A capture with the findings over it. */
export function Shot({ src, alt, marks, selected, onSelect, ignored = [], real, onArea, children }: Props) {
  const frame = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  const [drag, setDrag] = useState<{ from: { x: number; y: number }; to: { x: number; y: number } } | null>(null);

  useEffect(() => {
    if (!selected || !size) return;
    frame.current?.querySelector('[data-selected]')?.scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
  }, [selected, size]);

  const place = ({ x, y, width, height }: Rect) =>
    size ? { left: `${(x / size.width) * 100}%`, top: `${(y / size.height) * 100}%`, width: `${(width / size.width) * 100}%`, height: `${(height / size.height) * 100}%` } : {};
  const pointOf = (event: PointerEvent) => {
    const box = frame.current!.getBoundingClientRect();
    const share = (value: number) => Math.max(0, Math.min(1, value));
    return { x: Math.round(share((event.clientX - box.left) / box.width) * size!.width), y: Math.round(share((event.clientY - box.top) / box.height) * size!.height) };
  };
  const areaOf = ({ from, to }: NonNullable<typeof drag>): Rect => ({ x: Math.min(from.x, to.x), y: Math.min(from.y, to.y), width: Math.abs(from.x - to.x), height: Math.abs(from.y - to.y) });

  return (
    <div
      ref={frame}
      className="shot"
      data-real={real || undefined}
      data-drawing={onArea ? true : undefined}
      onPointerDown={(event) => {
        if (!onArea || !size) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        setDrag({ from: pointOf(event), to: pointOf(event) });
      }}
      onPointerMove={(event) => drag && setDrag({ ...drag, to: pointOf(event) })}
      onPointerUp={() => {
        const area = drag && areaOf(drag);
        setDrag(null);
        // A click without moving is not an area.
        if (area && area.width >= 4 && area.height >= 4) onArea?.(area);
      }}
      onPointerCancel={() => setDrag(null)}
    >
      <img src={src} alt={alt} draggable={false} onLoad={(event) => setSize({ width: event.currentTarget.naturalWidth, height: event.currentTarget.naturalHeight })} />
      {children}
      {ignored.map((area, index) => (
        <span key={index} className="ignored-area" style={place(area)} title="Área ignorada" />
      ))}
      {size &&
        !onArea &&
        marks.map(({ key, number, rect, severity, label }) => (
          <button key={key} className="mark" data-severity={severity} data-selected={key === selected || undefined} data-top={rect.y < 40 || undefined} style={place(rect)} aria-label={`Achado ${number}: ${label}`} title={label} onClick={() => onSelect(key)}>
            <b aria-hidden>{number}</b>
          </button>
        ))}
      {drag && <span className="ignored-area" style={place(areaOf(drag))} />}
    </div>
  );
}

/** A piece of a capture, in its real size, with some of what is around. */
export function Piece({ src, rect, label }: { src: string; rect: Rect | null; label: string }) {
  if (!rect) return null;
  const margin = 16;
  const [x, y] = [Math.max(0, rect.x - margin), Math.max(0, rect.y - margin)];
  const size = { width: Math.min(320, rect.x + rect.width + margin - x), height: Math.min(160, rect.y + rect.height + margin - y) };
  return (
    <figure className="piece">
      <figcaption>{label}</figcaption>
      <div role="img" aria-label={label} style={{ ...size, backgroundImage: `url("${src}")`, backgroundPosition: `-${x}px -${y}px` }} />
    </figure>
  );
}
