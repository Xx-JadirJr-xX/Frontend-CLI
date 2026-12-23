import { useRef, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react';
import { tidyCrop, updateClip } from '@tool/shared/edit';
import { placeInFrame } from '@tool/shared/layout';
import type { Clip, Crop, Project } from '@tool/shared/project';
import type { VideoTrack } from '@tool/shared/media';
import { change } from './store';

export const WHOLE: Crop = { x: 0, y: 0, width: 1, height: 1 };
const CORNERS = ['nw', 'ne', 'sw', 'se'] as const;
type Handle = (typeof CORNERS)[number] | 'move';
const NAMES: Record<Handle, string> = { move: 'Mover o recorte', nw: 'Canto de cima, à esquerda', ne: 'Canto de cima, à direita', sw: 'Canto de baixo, à esquerda', se: 'Canto de baixo, à direita' };
const LEAST = 0.05;

function drag(crop: Crop, handle: Handle, x: number, y: number): Crop {
  if (handle === 'move') return { ...crop, x: Math.min(1 - crop.width, Math.max(0, crop.x + x)), y: Math.min(1 - crop.height, Math.max(0, crop.y + y)) };
  let [left, top, right, bottom] = [crop.x, crop.y, crop.x + crop.width, crop.y + crop.height];
  if (handle.includes('w')) left = Math.min(right - LEAST, Math.max(0, left + x));
  else right = Math.max(left + LEAST, Math.min(1, right + x));
  if (handle.includes('n')) top = Math.min(bottom - LEAST, Math.max(0, top + y));
  else bottom = Math.max(top + LEAST, Math.min(1, bottom + y));
  return { x: left, y: top, width: right - left, height: bottom - top };
}

/** Over the whole video: what is inside the lines stays. */
export function CropOverlay({ project, clip, video }: { project: Project; clip: Clip; video: VideoTrack }) {
  const area = useRef<HTMLDivElement>(null);
  const start = useRef<{ x: number; y: number; crop: Crop; handle: Handle } | null>(null);
  const crop = clip.crop ?? WHOLE;
  const { target } = placeInFrame(video, { rotation: clip.rotation, crop: null }, project);
  const set = (next: Crop) => change((old) => updateClip(old, clip.id, { crop: tidyCrop(next) }), `crop-${clip.id}`);

  const down = (handle: Handle) => (event: PointerEvent) => {
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    start.current = { x: event.clientX, y: event.clientY, crop, handle };
  };
  const move = (event: PointerEvent) => {
    if (!start.current) return;
    const { width, height } = area.current!.getBoundingClientRect();
    set(drag(start.current.crop, start.current.handle, (event.clientX - start.current.x) / width, (event.clientY - start.current.y) / height));
  };
  const stop = () => (start.current = null);
  const keys = (handle: Handle) => (event: KeyboardEvent) => {
    const [x, y] = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key] ?? [];
    if (x === undefined || y === undefined) return;
    event.preventDefault();
    event.stopPropagation();
    set(drag(crop, handle, x / 100, y / 100));
  };
  const percent = (value: number) => `${value * 100}%`;
  const place: CSSProperties = { left: percent(target.x / project.width), top: percent(target.y / project.height), width: percent(target.width / project.width), height: percent(target.height / project.height) };
  const events = (handle: Handle) => ({ onPointerDown: down(handle), onPointerMove: move, onPointerUp: stop, onPointerCancel: stop, onKeyDown: keys(handle), 'aria-label': `${NAMES[handle]}. Use as setas.` });
  return (
    <div ref={area} className="crop-area" style={place}>
      <div className="crop-box" style={{ left: percent(crop.x), top: percent(crop.y), width: percent(crop.width), height: percent(crop.height) }}>
        <button className="crop-move" {...events('move')} />
        {CORNERS.map((corner) => (
          <button key={corner} className="crop-corner" data-corner={corner} {...events(corner)} />
        ))}
      </div>
    </div>
  );
}
