import { useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent, type RefObject } from 'react';
import { clampRect, nextNumber, shifted, type Edits, type Mark, type Point, type Rect, type Size } from '@tool/shared/edits';
import { areaOf, FONT, FONT_WEIGHT, LINE_HEIGHT, textSize } from './draw';
import { withRatio } from './crop';
import { changeMark, commit, commitSketch, currentEdits, editsOf, finishWriting, sketch, useEditor, type Editing } from './store';
import { useOriginal, usePainting } from './usePainting';

/** The corners and sides of an area, by where they are in it. */
const HANDLES = [
  { x: 0, y: 0, cursor: 'nwse-resize' },
  { x: 0.5, y: 0, cursor: 'ns-resize' },
  { x: 1, y: 0, cursor: 'nesw-resize' },
  { x: 1, y: 0.5, cursor: 'ew-resize' },
  { x: 1, y: 1, cursor: 'nwse-resize' },
  { x: 0.5, y: 1, cursor: 'ns-resize' },
  { x: 0, y: 1, cursor: 'nesw-resize' },
  { x: 0, y: 0.5, cursor: 'ew-resize' },
] as const;

/** What the pointer can take hold of, on the screen. */
const REACH = 8;
/** Less than this is a click, and not something drawn. */
const SMALLEST = 4;

const between = (a: Point, b: Point): Rect => ({ x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), width: Math.abs(a.x - b.x), height: Math.abs(a.y - b.y) });

/** Moves one side or corner of an area. It may cross to the other side. */
function stretch(rect: Rect, handle: Point, to: Point): Rect {
  const opposite = { x: rect.x + rect.width * (1 - handle.x), y: rect.y + rect.height * (1 - handle.y) };
  const moved = between(opposite, to);
  return { x: handle.x === 0.5 ? rect.x : moved.x, width: handle.x === 0.5 ? rect.width : moved.width, y: handle.y === 0.5 ? rect.y : moved.y, height: handle.y === 0.5 ? rect.height : moved.height };
}

function distanceTo(point: Point, a: Point, b: Point): number {
  const length = (b.x - a.x) ** 2 + (b.y - a.y) ** 2;
  const t = length ? Math.min(1, Math.max(0, ((point.x - a.x) * (b.x - a.x) + (point.y - a.y) * (b.y - a.y)) / length)) : 0;
  return Math.hypot(point.x - a.x - t * (b.x - a.x), point.y - a.y - t * (b.y - a.y));
}

function isAt(mark: Mark, point: Point, reach: number): boolean {
  if (mark.type === 'arrow') return distanceTo(point, mark.from, mark.to) <= reach + mark.width;
  const { x, y, width, height } = areaOf(mark);
  const inside = (more: number) => point.x >= x - more && point.y >= y - more && point.x <= x + width + more && point.y <= y + height + more;
  // A box is only its border: what is inside belongs to what is under it.
  if (mark.type === 'box') return inside(reach + mark.width / 2) && !inside(-reach - mark.width / 2);
  return inside(reach / 2);
}

/** The places of a mark that change it when dragged. Texts and numbers have only their size, in the panel. */
function handlesOf(mark: Mark): { at: Point; cursor: string; move: (to: Point) => Mark }[] {
  if (mark.type === 'arrow')
    return [
      { at: mark.from, cursor: 'move', move: (to) => ({ ...mark, from: to }) },
      { at: mark.to, cursor: 'move', move: (to) => ({ ...mark, to }) },
    ];
  if (mark.type !== 'box' && mark.type !== 'hide') return [];
  return HANDLES.map((handle) => ({
    at: { x: mark.rect.x + mark.rect.width * handle.x, y: mark.rect.y + mark.rect.height * handle.y },
    cursor: handle.cursor,
    move: (to) => ({ ...mark, rect: stretch(mark.rect, handle, to) }),
  }));
}

type Drag = { move: (to: Point) => void; end: (moved: boolean) => void; from: Point; moved: boolean };

/** What happens while the pointer is down, for each tool. */
function startDrag(at: Point, reach: number, size: Size): Omit<Drag, 'from' | 'moved'> | null {
  const { tool, selected, brush, crop } = useEditor.getState();
  const edits = currentEdits();
  const longest = Math.max(size.width, size.height);
  const weight = Math.max(1, (brush.weight * longest) / 1000);
  const set = useEditor.setState;

  if (tool === 'crop') {
    const ratio = useEditor.getState().ratio;
    const show = (rect: Rect) => set({ crop: clampRect(rect, size) });
    const handle = crop && HANDLES.find(({ x, y }) => Math.abs(crop.x + crop.width * x - at.x) <= reach && Math.abs(crop.y + crop.height * y - at.y) <= reach);
    if (crop && handle) return { move: (to) => show(withRatio(stretch(crop, handle, to), handle, ratio, size)), end: () => {} };
    if (crop && at.x >= crop.x && at.y >= crop.y && at.x <= crop.x + crop.width && at.y <= crop.y + crop.height)
      return {
        move: (to) => show({ ...crop, x: Math.min(size.width - crop.width, Math.max(0, crop.x + to.x - at.x)), y: Math.min(size.height - crop.height, Math.max(0, crop.y + to.y - at.y)) }),
        end: () => {},
      };
    return {
      move: (to) => show(withRatio(between(at, to), { x: to.x < at.x ? 0 : 1, y: to.y < at.y ? 0 : 1 }, ratio, size)),
      end: (moved) => {
        if (!moved) set({ crop: null });
      },
    };
  }

  const current = edits.marks.find(({ id }) => id === selected);
  const handle = current && handlesOf(current).find(({ at: place }) => Math.hypot(place.x - at.x, place.y - at.y) <= reach);
  if (current && handle) return { move: (to) => sketch(changeMark(edits, current.id, () => handle.move(to))), end: (moved) => (moved ? commitSketch() : sketch(null)) };

  const id = crypto.randomUUID();
  const add = (mark: Mark): Edits => ({ ...edits, marks: [...edits.marks, mark] });
  /** For what takes shape as it is dragged. */
  const drawing = (make: (to: Point) => Mark) => ({
    move: (to: Point) => {
      sketch(add(make(to)));
      set({ selected: id });
    },
    end: (moved: boolean) => {
      if (moved) return commitSketch();
      sketch(null);
      set({ selected: null });
    },
  });
  const { color } = brush;
  if (tool === 'arrow') return drawing((to) => ({ id, type: 'arrow', from: at, to, width: weight, color }));
  if (tool === 'box') return drawing((to) => ({ id, type: 'box', rect: between(at, to), width: weight, color }));
  if (tool === 'hide') return drawing((to) => ({ id, type: 'hide', rect: between(at, to), mode: brush.hide, color: '#000000' }));
  if (tool === 'number')
    return {
      move: () => {},
      end: () => {
        commit(add({ id, type: 'number', at, value: nextNumber(edits.marks), size: weight * 5, color }));
        set({ selected: id });
      },
    };

  // The one on top first.
  const under = edits.marks.toReversed().find((mark) => isAt(mark, at, reach));
  if (tool === 'text' && under?.type !== 'text')
    return {
      move: () => {},
      end: () => {
        commit(add({ id, type: 'text', at, text: '', size: weight * 6, color }), `text:${id}`);
        set({ selected: id, writing: id });
      },
    };
  if (!under) {
    set({ selected: null });
    return null;
  }
  set({ selected: under.id });
  return {
    move: (to) => sketch(changeMark(edits, under.id, () => shifted(under, to.x - at.x, to.y - at.y))),
    end: (moved) => {
      if (moved) return commitSketch();
      sketch(null);
      if (tool === 'text') set({ writing: under.id });
    },
  };
}

/** Where the text is written, over the place it will have in the picture. */
function TextInPlace({ mark, scale }: { mark: Extract<Mark, { type: 'text' }>; scale: number }) {
  const field = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    field.current?.focus();
    field.current?.select();
  }, []);
  const { width, height } = textSize(mark.text || ' ', mark.size);
  const room = mark.size;
  return (
    <textarea
      ref={field}
      className="text-in-place"
      aria-label="Texto da marca"
      value={mark.text}
      maxLength={5000}
      spellCheck={false}
      style={{
        left: (mark.at.x - width / 2 - room / 2) * scale,
        top: (mark.at.y - height / 2) * scale,
        width: (width + room) * scale,
        height: height * scale + 4,
        paddingInline: (room / 2) * scale - 1,
        color: mark.color,
        font: `${FONT_WEIGHT} ${mark.size * scale}px/${LINE_HEIGHT} ${FONT}`,
      }}
      // Kept from the first letter on, so nothing is lost if the program closes.
      onChange={(event) => commit(changeMark(currentEdits(), mark.id, (before) => ({ ...before, text: event.target.value }) as Mark), `text:${mark.id}`)}
      onBlur={finishWriting}
      onPointerDown={(event) => event.stopPropagation()}
      onKeyDown={(event) => {
        if (event.key !== 'Escape' && !(event.key === 'Enter' && event.ctrlKey)) return;
        event.stopPropagation();
        finishWriting();
      }}
    />
  );
}

function CropShade({ crop, size, scale }: { crop: Rect; size: Size; scale: number }) {
  const [x, y, width, height] = [crop.x * scale, crop.y * scale, crop.width * scale, crop.height * scale];
  return (
    <>
      <path className="crop-shade" fillRule="evenodd" d={`M0 0H${size.width * scale}V${size.height * scale}H0Z M${x} ${y}h${width}v${height}h${-width}Z`} />
      <rect className="crop-frame" data-testid="crop" x={x} y={y} width={width} height={height} />
      {[1 / 3, 2 / 3].map((part) => (
        <path key={part} className="crop-thirds" d={`M${x + width * part} ${y}v${height}M${x} ${y + height * part}h${width}`} />
      ))}
      {HANDLES.map((handle) => (
        <rect key={`${handle.x} ${handle.y}`} className="handle" style={{ cursor: handle.cursor }} x={x + width * handle.x - 5} y={y + height * handle.y - 5} width={10} height={10} />
      ))}
    </>
  );
}

function Selection({ mark, scale }: { mark: Mark; scale: number }) {
  const { x, y, width, height } = areaOf(mark);
  return (
    <>
      {mark.type !== 'arrow' && <rect className="selection" x={x * scale - 3} y={y * scale - 3} width={width * scale + 6} height={height * scale + 6} />}
      {handlesOf(mark).map(({ at, cursor }, index) => (
        <circle key={index} className="handle" style={{ cursor }} cx={at.x * scale} cy={at.y * scale} r={5} />
      ))}
    </>
  );
}

/** Around the picture, on both sides: a little more than in the style sheet, so no scroll bar ever appears. */
const MARGIN = 52;

/** How much of the picture fits, never larger than it is. */
export function useFit(box: RefObject<HTMLElement | null>, { width, height }: Size): number {
  const [room, setRoom] = useState<Size>({ width: 0, height: 0 });
  useLayoutEffect(() => {
    const element = box.current!;
    // Now, and not only when the observer answers: the picture would be tiny until then.
    const measure = () => setRoom({ width: element.clientWidth, height: element.clientHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [box]);
  return Math.min(1, Math.max(0.01, Math.min(((room.width - MARGIN) * devicePixelRatio) / width, ((room.height - MARGIN) * devicePixelRatio) / height)));
}

export function Stage({ editing, size, zoom, onZoom, box }: { editing: Editing; size: Size; zoom: number; onZoom: (zoom: number) => void; box: RefObject<HTMLDivElement | null> }) {
  const state = useEditor();
  const { tool, selected, writing, crop, comparing, draft } = state;
  const edits = editsOf(state);
  const canvas = useRef<HTMLCanvasElement>(null);
  const originalCanvas = useRef<HTMLCanvasElement>(null);
  const surface = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  const pan = useRef<{ x: number; y: number } | null>(null);
  const [holding, setHolding] = useState(false);
  // The text being written is in the field, and would be seen twice.
  const shown = useMemo(() => (writing ? { ...edits, marks: edits.marks.filter(({ id }) => id !== writing) } : edits), [edits, writing]);
  usePainting(canvas, editing.painter, editing.work, shown, draft !== null);
  useOriginal(originalCanvas, editing.painter, edits.shapes, comparing !== null);

  /** Points of the page for each one of the picture. */
  const scale = zoom / devicePixelRatio;
  const pointOf = (event: { clientX: number; clientY: number }): Point => {
    const { left, top } = surface.current!.getBoundingClientRect();
    return { x: (event.clientX - left) / scale, y: (event.clientY - top) / scale };
  };

  // The place under the pointer stays under it when the size changes.
  const anchor = useRef<{ point: Point; clientX: number; clientY: number } | null>(null);
  useLayoutEffect(() => {
    const kept = anchor.current;
    anchor.current = null;
    if (!kept || !box.current || !surface.current) return;
    const { left, top } = surface.current.getBoundingClientRect();
    box.current.scrollBy(left + kept.point.x * scale - kept.clientX, top + kept.point.y * scale - kept.clientY);
  }, [scale, box]);
  const wheel = useRef<(event: WheelEvent) => void>(() => {});
  wheel.current = (event) => {
    if (!event.ctrlKey) return;
    event.preventDefault();
    anchor.current = { point: pointOf(event), clientX: event.clientX, clientY: event.clientY };
    onZoom(zoom * 1.0015 ** -event.deltaY);
  };
  useEffect(() => {
    const element = box.current!;
    // React listens in a way that cannot stop the page itself from growing.
    const listener = (event: WheelEvent) => wheel.current(event);
    element.addEventListener('wheel', listener, { passive: false });
    return () => element.removeEventListener('wheel', listener);
  }, [box]);

  // Space takes hold of the picture, as in other editors.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.code !== 'Space' || (event.target instanceof Element && event.target.closest('input:not([type=range]), textarea, select, button, dialog'))) return;
      event.preventDefault();
      setHolding(event.type === 'keydown');
    };
    const release = () => setHolding(false);
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onKey);
    window.addEventListener('blur', release);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onKey);
      window.removeEventListener('blur', release);
    };
  }, []);

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button === 1 || holding) {
      event.preventDefault();
      pan.current = { x: event.clientX, y: event.clientY };
      return event.currentTarget.setPointerCapture(event.pointerId);
    }
    if (event.button !== 0 || comparing !== null) return;
    const { left, top } = event.currentTarget.getBoundingClientRect();
    // The scroll bars are part of the element too.
    if (event.clientX - left >= event.currentTarget.clientWidth || event.clientY - top >= event.currentTarget.clientHeight) return;
    event.preventDefault();
    // A click outside of a text only ends it.
    const wasWriting = useEditor.getState().writing !== null;
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    if (wasWriting) return finishWriting();
    const from = pointOf(event);
    const started = startDrag(from, REACH / scale, size);
    if (!started) return;
    drag.current = { ...started, from, moved: false };
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const onPointerMove = (event: PointerEvent) => {
    if (pan.current) {
      box.current?.scrollBy(pan.current.x - event.clientX, pan.current.y - event.clientY);
      pan.current = { x: event.clientX, y: event.clientY };
      return;
    }
    const current = drag.current;
    if (!current) return;
    const to = pointOf(event);
    current.moved ||= Math.hypot(to.x - current.from.x, to.y - current.from.y) * scale >= SMALLEST;
    if (current.moved) current.move(to);
  };
  const onPointerUp = () => {
    pan.current = null;
    const current = drag.current;
    drag.current = null;
    current?.end(current.moved);
  };
  const onPointerCancel = () => {
    pan.current = null;
    if (drag.current) sketch(null);
    drag.current = null;
  };

  const mark = edits.marks.find(({ id }) => id === selected);
  const [width, height] = [size.width * scale, size.height * scale];
  const seen = { width, height, imageRendering: zoom >= 2 ? ('pixelated' as const) : undefined };
  return (
    <div ref={box} className="stage" data-tool={tool} data-holding={holding || undefined} onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerCancel}>
      <div ref={surface} className="surface" style={{ width, height }}>
        <canvas ref={canvas} data-testid="result" style={seen} aria-label={`${editing.name}, com as edições`} />
        {comparing !== null && (
          <>
            <canvas ref={originalCanvas} data-testid="original" style={{ ...seen, clipPath: `inset(0 ${100 - comparing}% 0 0)` }} aria-label="Original" />
            <span className="compare-line" style={{ left: `${comparing}%` }} />
          </>
        )}
        <svg className="overlay" width={width} height={height} aria-hidden>
          {tool === 'crop' && <CropShade crop={crop ?? { x: 0, y: 0, ...size }} size={size} scale={scale} />}
          {tool !== 'crop' && comparing === null && mark && mark.id !== writing && <Selection mark={mark} scale={scale} />}
        </svg>
        {mark?.type === 'text' && mark.id === writing && <TextInPlace key={mark.id} mark={mark} scale={scale} />}
      </div>
    </div>
  );
}
