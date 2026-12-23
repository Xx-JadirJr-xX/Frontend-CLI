// Everything that changes a project. Each function returns another project and leaves the one it got as it was.
import { even, fitWithin } from './convert';
import type { Media } from './media';
import { LIMITS, PROJECT_RATES, type Clip, type Crop, type Project, type ProjectRate, type Rotation, type Soundtrack, type TextItem } from './project';

export const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value));
/** Seconds that a clip takes on the timeline. */
export const lengthOf = ({ start, end, speed }: Pick<Clip, 'start' | 'end' | 'speed'>): number => (end - start) / speed;

export interface Placed {
  clip: Clip;
  index: number;
  /** Seconds of the finished video. */
  from: number;
  to: number;
}

export function placeClips({ clips }: Pick<Project, 'clips'>): Placed[] {
  let at = 0;
  return clips.map((clip, index) => ({ clip, index, from: at, to: (at += lengthOf(clip)) }));
}

export const durationOf = ({ clips }: Pick<Project, 'clips'>): number => clips.reduce((sum, clip) => sum + lengthOf(clip), 0);

/** The clip that is on the screen at this time. The last one goes on to the very end. */
export function clipAt(project: Pick<Project, 'clips'>, time: number): Placed | null {
  const placed = placeClips(project);
  return placed.find(({ to }) => time < to) ?? placed.at(-1) ?? null;
}

const changeClip = (project: Project, id: string, change: (clip: Clip) => Clip): Project => ({ ...project, clips: project.clips.map((clip) => (clip.id === id ? change(clip) : clip)) });
const newId = (): string => crypto.randomUUID();
const shortest = ({ fps }: Pick<Project, 'fps'>) => 1 / fps;
/** Seconds of the file that take one frame. A clip with less than that would not show up at all. */
const leastOf = (project: Project, { speed }: Pick<Clip, 'speed'>) => shortest(project) * speed;

export const emptyProject = (name: string): Project => ({ id: newId(), name, width: 1920, height: 1080, fps: 30, clips: [], texts: [], soundtrack: null });

const nearestRate = (fps: number): ProjectRate => PROJECT_RATES.reduce((best, rate) => (Math.abs(rate - fps) < Math.abs(best - fps) ? rate : best));

/** The first video gives the project its shape. Larger ones than 4K are brought down to it. */
export function addClips(project: Project, media: Media[], index = project.clips.length): Project {
  const videos = media.filter(({ video }) => video);
  const [first] = videos;
  if (!first?.video) return project;
  const added = videos.map(({ id, duration }): Clip => ({ id: newId(), media: id, start: 0, end: duration, speed: 1, volume: 1, muted: false, rotation: 0, crop: null }));
  const shape = project.clips.length ? {} : { ...fitWithin(first.video, 2160), fps: nearestRate(first.video.fps) };
  return { ...project, ...shape, clips: project.clips.toSpliced(index, 0, ...added).slice(0, LIMITS.clips) };
}

/** Cuts in two the clip at this time. Does nothing right at its edges. */
export function splitAt(project: Project, time: number): Project {
  const found = clipAt(project, time);
  if (!found || time - found.from < shortest(project) || found.to - time < shortest(project) || project.clips.length >= LIMITS.clips) return project;
  const { clip, index, from } = found;
  const cut = clip.start + (time - from) * clip.speed;
  return { ...project, clips: project.clips.toSpliced(index, 1, { ...clip, end: cut }, { ...clip, id: newId(), start: cut }) };
}

export const removeClip = (project: Project, id: string): Project => ({ ...project, clips: project.clips.filter((clip) => clip.id !== id) });

export function duplicateClip(project: Project, id: string): Project {
  const index = project.clips.findIndex((clip) => clip.id === id);
  if (index < 0 || project.clips.length >= LIMITS.clips) return project;
  return { ...project, clips: project.clips.toSpliced(index + 1, 0, { ...project.clips[index]!, id: newId() }) };
}

/** `index` is where it ends up. */
export function moveClip(project: Project, id: string, index: number): Project {
  const from = project.clips.findIndex((clip) => clip.id === id);
  const to = clamp(index, 0, project.clips.length - 1);
  if (from < 0 || from === to) return project;
  return { ...project, clips: project.clips.toSpliced(from, 1).toSpliced(to, 0, project.clips[from]!) };
}

/** Moves one end of a clip to another second of its file. */
export function trimClip(project: Project, id: string, edge: 'start' | 'end', second: number, duration: number): Project {
  return changeClip(project, id, (clip) => {
    const least = leastOf(project, clip);
    return edge === 'start' ? { ...clip, start: clamp(second, 0, clip.end - least) } : { ...clip, end: clamp(second, clip.start + least, duration) };
  });
}

/** The end of the clip at this time that is nearer to the start of the video goes to where the time is. */
export function trimTo(project: Project, time: number, edge: 'start' | 'end'): Project {
  const found = clipAt(project, time);
  if (!found) return project;
  const { clip, from } = found;
  const second = clip.start + (time - from) * clip.speed;
  const least = leastOf(project, clip);
  if (edge === 'start' ? second <= clip.start || second > clip.end - least : second >= clip.end || second < clip.start + least) return project;
  return changeClip(project, clip.id, (old) => ({ ...old, [edge]: second }));
}

export const updateClip = (project: Project, id: string, changes: Partial<Pick<Clip, 'speed' | 'volume' | 'muted' | 'crop'>>): Project =>
  changeClip(project, id, (clip) => {
    const next = { ...clip, ...changes };
    // Not so fast that it is gone in less than a frame.
    const fastest = Math.max(LIMITS.speed.min, Math.min(LIMITS.speed.max, (next.end - next.start) * project.fps));
    return { ...next, speed: clamp(next.speed, LIMITS.speed.min, fastest), volume: clamp(next.volume, LIMITS.volume.min, LIMITS.volume.max), crop: next.crop && tidyCrop(next.crop) };
  });

/** Stays inside the video, and the whole of it is the same as no crop. */
export function tidyCrop(crop: Crop): Crop | null {
  const width = clamp(crop.width, LIMITS.crop, 1);
  const height = clamp(crop.height, LIMITS.crop, 1);
  const tidy = { x: clamp(crop.x, 0, 1 - width), y: clamp(crop.y, 0, 1 - height), width, height };
  return width > 0.999 && height > 0.999 ? null : tidy;
}

/** A quarter turn. What was chosen by the crop turns with the video. */
export const rotateClip = (project: Project, id: string, direction: 1 | -1): Project =>
  changeClip(project, id, (clip) => {
    const { crop } = clip;
    const turned = crop && (direction === 1 ? { x: 1 - crop.y - crop.height, y: crop.x, width: crop.height, height: crop.width } : { x: crop.y, y: 1 - crop.x - crop.width, width: crop.height, height: crop.width });
    return { ...clip, rotation: ((clip.rotation + direction * 90 + 360) % 360) as Rotation, crop: turned };
  });

export function addText(project: Project, time: number): { project: Project; id: string } {
  const total = durationOf(project);
  const start = clamp(time, 0, Math.max(0, total - 0.5));
  const text: TextItem = { id: newId(), text: 'Seu texto', start, end: Math.min(total, start + 4), x: 0.5, y: 0.85, size: 0.08, font: 'Segoe UI', bold: true, color: '#ffffff', box: true };
  return { project: { ...project, texts: [...project.texts, text].slice(0, LIMITS.texts) }, id: text.id };
}

export const updateText = (project: Project, id: string, changes: Partial<Omit<TextItem, 'id'>>): Project => ({
  ...project,
  texts: project.texts.map((text) => {
    if (text.id !== id) return text;
    const next = { ...text, ...changes };
    const start = clamp(next.start, 0, next.end - 0.1);
    return { ...next, text: next.text.slice(0, LIMITS.text), start: Math.max(0, start), end: Math.max(next.end, start + 0.1), x: clamp(next.x, 0, 1), y: clamp(next.y, 0, 1), size: clamp(next.size, 0.02, 0.5) };
  }),
});

export const removeText = (project: Project, id: string): Project => ({ ...project, texts: project.texts.filter((text) => text.id !== id) });

/** Seconds that the track takes to go away at the end. */
export const fadeOf = (total: number): number => Math.min(2, total / 4);

/** How loud the track is at this time. The same as `afade` does in the finished video. */
export const trackVolume = ({ volume, fade }: Pick<Soundtrack, 'volume' | 'fade'>, time: number, total: number): number => (fade ? volume * clamp((total - time) / fadeOf(total), 0, 1) : volume);

/** The files that a project uses, each one once. */
export const mediaOf = ({ clips, soundtrack }: Project): string[] => [...new Set([...clips.map(({ media }) => media), ...(soundtrack ? [soundtrack.media] : [])])];

/** The frame of the project in the size it is exported. */
export const exportSize = (project: Project, resolution: number | null): { width: number; height: number } => {
  const { width, height } = fitWithin(project, resolution);
  return { width: even(width), height: even(height) };
};
