import { Music, Type, VolumeX } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { clamp, durationOf, lengthOf, moveClip, placeClips, trimClip, updateText, type Placed } from '@tool/shared/edit';
import type { Project, TextItem } from '@tool/shared/project';
import { formatLength, formatMoment, formatSpeed } from '../format';
import { change, seek, useEditor, type Selection } from './store';

/** Pixels for each second. */
const ZOOM = { min: 2, max: 400 };
/** Space before the first clip, so its edge can be held. */
const EDGE = 12;
const PICTURE = 96;
/** Pixels that count as a drag. */
const START = 5;
const STEPS = [0.1, 0.5, 1, 2, 5, 10, 30, 60, 300, 600, 1800];

const select = (selection: Selection) => useEditor.setState({ selection });

/** Follows the pointer until it is let go. `onMove` gets the pixels since the beginning. */
function useDrag(onMove: (pixels: number, event: PointerEvent) => void, onStop?: (moved: boolean) => void) {
  const from = useRef<{ x: number; moved: boolean } | null>(null);
  const stop = () => {
    if (from.current) onStop?.(from.current.moved);
    from.current = null;
  };
  return {
    onPointerDown: (event: PointerEvent) => {
      if (event.button !== 0) return;
      event.stopPropagation();
      event.currentTarget.setPointerCapture(event.pointerId);
      from.current = { x: event.clientX, moved: false };
    },
    onPointerMove: (event: PointerEvent) => {
      if (!from.current) return;
      const pixels = event.clientX - from.current.x;
      if (!from.current.moved && Math.abs(pixels) < START) return;
      from.current.moved = true;
      onMove(pixels, event);
    },
    onPointerUp: stop,
    onPointerCancel: stop,
  };
}

function Edge({ side, onMove, onStart }: { side: 'start' | 'end'; onMove: (pixels: number) => void; onStart: () => void }) {
  const drag = useDrag(onMove);
  return (
    <span
      className="edge"
      data-side={side}
      {...drag}
      onPointerDown={(event) => {
        onStart();
        drag.onPointerDown(event);
      }}
    />
  );
}

/** Pictures of the part of the video that is in the clip. */
function Pictures({ placed, zoom }: { placed: Placed; zoom: number }) {
  const { clip } = placed;
  const strip = useEditor((state) => state.previews[clip.media]?.strip);
  const duration = useEditor((state) => state.media[clip.media]?.duration ?? 0);
  if (!strip || !duration) return null;
  const width = lengthOf(clip) * zoom;
  const count = Math.min(200, Math.ceil(width / PICTURE));
  return (
    <span className="pictures" aria-hidden>
      {Array.from({ length: count }, (_, index) => {
        const second = clip.start + ((index + 0.5) / count) * (clip.end - clip.start);
        const picture = clamp(Math.floor((second / duration) * strip.frames), 0, strip.frames - 1);
        return <span key={index} style={{ width: PICTURE, backgroundImage: `url(${strip.url})`, backgroundSize: `${strip.frames * 100}% 100%`, backgroundPosition: `${(picture / (strip.frames - 1)) * 100}% 0` }} />;
      })}
    </span>
  );
}

function ClipBlock({ project, placed, zoom }: { project: Project; placed: Placed; zoom: number }) {
  const { clip, index, from } = placed;
  const media = useEditor((state) => state.media[clip.media]);
  const missing = useEditor((state) => state.missing.includes(clip.media));
  const selected = useEditor((state) => state.selection?.kind === 'clip' && state.selection.id === clip.id);
  const [shift, setShift] = useState<number | null>(null);
  const origin = useRef(clip);
  const width = lengthOf(clip) * zoom;
  const pick = () => select({ kind: 'clip', id: clip.id });

  /** Where it would go if it were let go here: before the first clip whose middle is after its own. */
  const target = (pixels: number) => {
    const middle = from + lengthOf(clip) / 2 + pixels / zoom;
    return placeClips(project).filter((other) => other.clip.id !== clip.id && (other.from + other.to) / 2 < middle).length;
  };
  const drag = useDrag(setShift, (moved) => {
    if (moved && shift !== null) change((old) => moveClip(old, clip.id, target(shift)));
    setShift(null);
  });
  const trim = (edge: 'start' | 'end') => (pixels: number) => {
    const old = origin.current;
    change((current) => trimClip(current, clip.id, edge, old[edge] + (pixels / zoom) * old.speed, media?.duration ?? old.end), `trim-${edge}-${clip.id}`);
  };
  const hold = () => {
    origin.current = clip;
    pick();
  };
  return (
    <li className="clip" style={{ left: from * zoom, width, transform: shift === null ? undefined : `translateX(${shift}px)` }} data-moving={shift !== null || undefined} data-missing={missing || undefined}>
      <button className="clip-body" aria-pressed={selected} aria-label={`Trecho ${index + 1}, ${media?.name ?? ''}, ${formatMoment(lengthOf(clip))}`} title={media?.name} {...drag} onClick={pick}>
        <Pictures placed={placed} zoom={zoom} />
        <span className="clip-name">
          {clip.muted && <VolumeX size={12} aria-label="Sem som" />}
          {clip.speed !== 1 && <b>{formatSpeed(clip.speed)}</b>} {media?.name}
        </span>
      </button>
      {selected && (
        <>
          <Edge side="start" onStart={hold} onMove={trim('start')} />
          <Edge side="end" onStart={hold} onMove={trim('end')} />
        </>
      )}
    </li>
  );
}

function TextBlock({ item, zoom, total }: { item: TextItem; zoom: number; total: number }) {
  const selected = useEditor((state) => state.selection?.kind === 'text' && state.selection.id === item.id);
  const origin = useRef(item);
  const pick = () => {
    origin.current = item;
    select({ kind: 'text', id: item.id });
  };
  const set = (changes: Partial<TextItem>) => change((project) => updateText(project, item.id, changes), `text-time-${item.id}`);
  const drag = useDrag((pixels) => {
    const { start, end } = origin.current;
    const by = clamp(pixels / zoom, -start, Math.max(0, total - end));
    set({ start: start + by, end: end + by });
  });
  return (
    <li className="clip text-clip" style={{ left: item.start * zoom, width: Math.max(8, (item.end - item.start) * zoom) }}>
      <button
        className="clip-body"
        aria-pressed={selected}
        aria-label={`Texto na linha do tempo: ${item.text}`}
        {...drag}
        onPointerDown={(event) => {
          pick();
          drag.onPointerDown(event);
        }}
        onClick={pick}
      >
        <Type size={12} aria-hidden /> {item.text}
      </button>
      {selected && (
        <>
          <Edge side="start" onStart={pick} onMove={(pixels) => set({ start: clamp(origin.current.start + pixels / zoom, 0, origin.current.end - 0.1) })} />
          <Edge side="end" onStart={pick} onMove={(pixels) => set({ end: Math.max(origin.current.start + 0.1, origin.current.end + pixels / zoom) })} />
        </>
      )}
    </li>
  );
}

function Playhead({ zoom, scroller }: { zoom: number; scroller: { current: HTMLDivElement | null } }) {
  const time = useEditor((state) => state.time);
  const playing = useEditor((state) => state.playing);
  useLayoutEffect(() => {
    const element = scroller.current;
    if (!element || !playing) return;
    const at = time * zoom + EDGE;
    // A page at a time, so the pictures are still while it plays.
    if (at > element.scrollLeft + element.clientWidth - 24 || at < element.scrollLeft) element.scrollLeft = at - 24;
  }, [time, zoom, playing, scroller]);
  return <div className="playhead" style={{ transform: `translateX(${time * zoom}px)` }} />;
}

export function Timeline({ project, children }: { project: Project; children: ReactNode }) {
  const scroller = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState<number | null>(null);
  const [room, setRoom] = useState(800);
  const total = durationOf(project);
  // Until the user chooses, everything fits.
  const scale = zoom ?? clamp((room - EDGE * 2 - 40) / Math.max(total, 1), ZOOM.min, ZOOM.max);
  const step = STEPS.find((seconds) => seconds * scale >= 64) ?? 3600;
  const tracks = project.soundtrack;
  const soundName = useEditor((state) => (tracks ? state.media[tracks.media]?.name : undefined));
  const soundSelected = useEditor((state) => state.selection?.kind === 'sound');

  useEffect(() => {
    const observer = new ResizeObserver(() => setRoom(scroller.current!.clientWidth));
    observer.observe(scroller.current!);
    return () => observer.disconnect();
  }, []);

  const zoomTo = (next: number) => {
    const element = scroller.current!;
    const { time } = useEditor.getState();
    const before = time * scale - element.scrollLeft;
    const value = clamp(next, ZOOM.min, ZOOM.max);
    setZoom(value);
    // The playhead stays where it was on the screen.
    requestAnimationFrame(() => (element.scrollLeft = time * value - before));
  };
  useEffect(() => {
    const element = scroller.current!;
    const onWheel = (event: WheelEvent) => {
      if (event.ctrlKey) {
        event.preventDefault();
        zoomTo(scale * (event.deltaY < 0 ? 1.2 : 1 / 1.2));
      } else if (!event.shiftKey && event.deltaY && element.scrollWidth > element.clientWidth) {
        event.preventDefault();
        element.scrollLeft += event.deltaY;
      }
    };
    element.addEventListener('wheel', onWheel, { passive: false });
    return () => element.removeEventListener('wheel', onWheel);
  });

  const goTo = (event: PointerEvent) => {
    const box = event.currentTarget.getBoundingClientRect();
    useEditor.setState({ playing: false });
    seek((event.clientX - box.left) / scale);
  };
  return (
    <section className="timeline" aria-label="Linha do tempo">
      <div className="timeline-tools">
        {children}
        <label className="zoom">
          Zoom
          <input type="range" min={Math.log(ZOOM.min)} max={Math.log(ZOOM.max)} step={0.05} value={Math.log(scale)} onChange={(event) => zoomTo(Math.exp(Number(event.target.value)))} onDoubleClick={() => setZoom(null)} title="Clique duas vezes para ver tudo" />
        </label>
      </div>
      <div ref={scroller} className="timeline-scroll" onClick={(event) => !(event.target as Element).closest('.clip, .ruler') && select(null)}>
        <div className="tracks" style={{ width: total * scale + 40, marginLeft: EDGE }}>
          <div
            className="ruler"
            onPointerDown={(event) => {
              event.currentTarget.setPointerCapture(event.pointerId);
              goTo(event);
            }}
            onPointerMove={(event) => event.buttons === 1 && goTo(event)}
          >
            {Array.from({ length: Math.min(2000, Math.floor(total / step) + 1) }, (_, index) => (
              <span key={index} style={{ left: index * step * scale }}>
                {step < 1 ? formatMoment(index * step) : formatLength(index * step)}
              </span>
            ))}
          </div>
          {project.texts.length > 0 && (
            <ul className="track text-track" aria-label="Textos">
              {project.texts.map((item) => (
                <TextBlock key={item.id} item={item} zoom={scale} total={total} />
              ))}
            </ul>
          )}
          <ul className="track clip-track" aria-label="Trechos">
            {placeClips(project).map((placed) => (
              <ClipBlock key={placed.clip.id} project={project} placed={placed} zoom={scale} />
            ))}
          </ul>
          {tracks && (
            <div className="track sound-track">
              <div className="clip sound-clip" style={{ left: 0, width: total * scale }}>
                <button className="clip-body" aria-pressed={soundSelected} aria-label={`Trilha: ${soundName ?? ''}`} onClick={() => select({ kind: 'sound' })}>
                  <Music size={12} aria-hidden /> {soundName}
                </button>
              </div>
            </div>
          )}
          <Playhead zoom={scale} scroller={scroller} />
        </div>
      </div>
    </section>
  );
}
