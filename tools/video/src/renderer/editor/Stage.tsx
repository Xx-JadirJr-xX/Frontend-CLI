import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from 'react';
import { clipAt, updateText } from '@tool/shared/edit';
import type { Project, TextItem } from '@tool/shared/project';
import type { Size } from '@tool/shared/convert';
import { CropOverlay } from './CropOverlay';
import { Player } from './player';
import { change, preparePreview, useEditor } from './store';
import { drawText, textBox } from './text';

/** The largest size with the shape of the project that fits in the space there is. */
function useFit({ width, height }: Size) {
  const room = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<Size>({ width: 0, height: 0 });
  useLayoutEffect(() => {
    const measure = () => {
      const { clientWidth, clientHeight } = room.current!;
      const scale = Math.min(clientWidth / width, clientHeight / height);
      setSize({ width: Math.floor(width * scale), height: Math.floor(height * scale) });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(room.current!);
    return () => observer.disconnect();
  }, [width, height]);
  return { room, size };
}

const isShown = ({ start, end }: TextItem, time: number) => time >= start && time < end;

function Texts({ project, size }: { project: Project; size: Size }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const selection = useEditor((state) => state.selection);
  // Changes only when a text comes or goes, not with every frame.
  const shown = useEditor((state) => project.texts.filter((text) => isShown(text, state.time)).map(({ id }) => id).join());
  const texts = project.texts.filter(({ id }) => shown.includes(id));
  const drag = useRef<{ x: number; y: number; item: TextItem } | null>(null);
  useLayoutEffect(() => {
    const density = window.devicePixelRatio;
    const frame = { width: Math.round(size.width * density), height: Math.round(size.height * density) };
    Object.assign(canvas.current!, frame);
    const context = canvas.current!.getContext('2d')!;
    for (const text of texts) drawText(context, text, frame);
  });
  const move = (event: PointerEvent) => {
    if (!drag.current) return;
    const { x, y, item } = drag.current;
    change((old) => updateText(old, item.id, { x: item.x + (event.clientX - x) / size.width, y: item.y + (event.clientY - y) / size.height }), `text-place-${item.id}`);
  };
  return (
    <>
      <canvas ref={canvas} className="text-layer" />
      {texts.map((item) => {
        const { x, y, width, height } = textBox(item, size);
        return (
          <button
            key={item.id}
            className="text-handle"
            aria-label={`Texto: ${item.text}`}
            aria-pressed={selection?.kind === 'text' && selection.id === item.id}
            style={{ left: x, top: y, width, height }}
            onPointerDown={(event) => {
              event.currentTarget.setPointerCapture(event.pointerId);
              drag.current = { x: event.clientX, y: event.clientY, item };
              useEditor.setState({ selection: { kind: 'text', id: item.id } });
            }}
            onPointerMove={move}
            onPointerUp={() => (drag.current = null)}
            onPointerCancel={() => (drag.current = null)}
          />
        );
      })}
    </>
  );
}

/** What is said over the picture while there is none. */
function StageNote({ project }: { project: Project }) {
  const media = useEditor((state) => clipAt(project, state.time)?.clip.media ?? null);
  const preview = useEditor((state) => (media ? state.previews[media] : undefined));
  const missing = useEditor((state) => media !== null && state.missing.includes(media));
  if (!media) return <p className="stage-note">Arraste vídeos para a linha do tempo</p>;
  if (missing) return <p className="stage-note">Este vídeo não está mais onde estava</p>;
  if (preview?.error) return <p className="stage-note">Sem prévia: {preview.error}</p>;
  if (preview && !preview.url) {
    return (
      <p className="stage-note" role="status">
        Preparando a prévia: {Math.floor(preview.progress * 100)}%
      </p>
    );
  }
  return null;
}

export function Stage({ project }: { project: Project }) {
  const { room, size } = useFit(project);
  const boxes = useRef<[HTMLDivElement | null, HTMLDivElement | null]>([null, null]);
  const track = useRef<HTMLAudioElement>(null);
  const player = useRef<Player>(null);
  const cropping = useEditor((state) => state.cropping);
  const media = useEditor((state) => state.media);
  const cropped = cropping ? project.clips.find(({ id }) => id === cropping) : undefined;
  const croppedVideo = cropped && media[cropped.media]?.video;

  useEffect(() => {
    /** Files that did not play even as a light copy. Trying again would never end. */
    const hopeless = new Set<string>();
    const made = new Player(boxes.current as [HTMLElement, HTMLElement], track.current!, {
      onTime: (time) => useEditor.setState({ time }),
      onEnd: () => useEditor.setState({ playing: false }),
      onFail: (id) => {
        const { previews } = useEditor.getState();
        if (!previews[id]?.url || hopeless.has(id)) return;
        if (previews[id].url.includes('previa')) {
          hopeless.add(id);
          useEditor.setState({ previews: { ...previews, [id]: { ...previews[id], url: null, error: 'este vídeo não pôde ser mostrado.' } } });
        } else preparePreview(id, true);
      },
    });
    player.current = made;
    const sync = (state: ReturnType<typeof useEditor.getState>, before?: typeof state) => {
      if (state.project && (!before || state.project !== before.project || state.previews !== before.previews || state.media !== before.media || state.cropping !== before.cropping)) {
        made.update({ project: state.project, media: state.media, cropping: state.cropping, urls: Object.fromEntries(Object.entries(state.previews).map(([id, { url }]) => [id, url])) });
      }
      // Right now and not after React draws: by then the player would have moved on.
      made.seek(state.time);
      if (state.playing !== before?.playing) state.playing ? made.play() : made.pause();
    };
    sync(useEditor.getState());
    const stop = useEditor.subscribe(sync);
    return () => {
      stop();
      made.dispose();
    };
  }, []);

  return (
    <div ref={room} className="stage-room">
      <div className="stage" style={size} role="img" aria-label="Prévia do vídeo">
        {[0, 1].map((index) => (
          <div key={index} ref={(element) => void (boxes.current[index as 0 | 1] = element)} className="screen" hidden>
            {/* The address of the page is a file, so the sound needs the permission that the protocol gives. */}
            <video crossOrigin="anonymous" preload="auto" playsInline />
          </div>
        ))}
        <audio ref={track} crossOrigin="anonymous" preload="auto" />
        {cropped && croppedVideo ? <CropOverlay project={project} clip={cropped} video={croppedVideo} /> : <Texts project={project} size={size} />}
        <StageNote project={project} />
      </div>
    </div>
  );
}
