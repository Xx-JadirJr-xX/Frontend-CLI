import { Crop as CropIcon, RotateCcw, RotateCw, Trash2 } from 'lucide-react';
import { fitWithin, type Size } from '@tool/shared/convert';
import { durationOf, lengthOf, tidyCrop, trimClip, updateClip, updateText } from '@tool/shared/edit';
import { turned } from '@tool/shared/layout';
import type { VideoTrack } from '@tool/shared/media';
import { FONTS, LIMITS, PROJECT_RATES, type Clip, type Crop, type Project, type ProjectRate, type TextItem } from '@tool/shared/project';
import { formatNumber, formatSpeed } from '../format';
import { pickSound, removeSelected, rotate, toggleCrop } from './actions';
import { Check, MomentField, Slider } from './fields';
import { change, useEditor } from './store';
import { WHOLE } from './CropOverlay';

const SPEEDS = [0.25, 0.5, 1, 1.5, 2, 4];
const percent = (value: number) => `${Math.round(value * 100)}%`;
const SHAPES = [
  { name: '16:9', ratio: 16 / 9 },
  { name: '9:16', ratio: 9 / 16 },
  { name: '1:1', ratio: 1 },
  { name: '4:5', ratio: 4 / 5 },
];

function Remove({ children }: { children: string }) {
  return (
    <button className="button" data-kind="danger" onClick={removeSelected}>
      <Trash2 size={15} aria-hidden /> {children}
    </button>
  );
}

/** The largest part with this shape, around the same middle. */
function shaped(video: VideoTrack, clip: Clip, ratio: number): Crop | null {
  const { width, height } = turned(video, clip);
  const old = clip.crop ?? WHOLE;
  const relative = ratio / (width / height);
  const size = relative > 1 ? { width: 1, height: 1 / relative } : { width: relative, height: 1 };
  return tidyCrop({ ...size, x: old.x + old.width / 2 - size.width / 2, y: old.y + old.height / 2 - size.height / 2 });
}

function ClipPanel({ clip }: { clip: Clip }) {
  const media = useEditor((state) => state.media[clip.media]);
  const cropping = useEditor((state) => state.cropping === clip.id);
  const replaced = useEditor((state) => state.project?.soundtrack?.replace ?? false);
  const set = (changes: Parameters<typeof updateClip>[2], what?: string) => change((project) => updateClip(project, clip.id, changes), what && `${what}-${clip.id}`);
  const trim = (edge: 'start' | 'end') => (seconds: number) => change((project) => trimClip(project, clip.id, edge, seconds, media?.duration ?? clip.end));
  const ratio = (shape: number) => () => media?.video && set({ crop: shaped(media.video, clip, shape) });
  return (
    <>
      <h2>Trecho</h2>
      <p className="muted clip-file" title={media && `${media.folder}${media.folder.includes('\\') ? '\\' : '/'}${media.name}`}>
        {media?.name}
      </p>
      <div className="fields pair">
        <MomentField label="Começa em" value={clip.start} onChange={trim('start')} />
        <MomentField label="Termina em" value={clip.end} onChange={trim('end')} />
      </div>
      <Slider label="Velocidade" value={Math.log2(clip.speed)} min={-2} max={2} step={0.05} text={formatSpeed(clip.speed)} onChange={(value) => set({ speed: Math.round(2 ** value * 20) / 20 }, 'speed')} onReset={() => set({ speed: 1 })} />
      <div className="chips" role="group" aria-label="Velocidades prontas">
        {SPEEDS.map((speed) => (
          <button key={speed} className="chip" aria-pressed={clip.speed === speed} onClick={() => set({ speed })}>
            {formatSpeed(speed)}
          </button>
        ))}
      </div>
      {media?.audio ? (
        <>
          <Slider label="Volume" value={clip.volume} min={0} max={LIMITS.volume.max} step={0.05} text={percent(clip.volume)} onChange={(volume) => set({ volume }, 'volume')} onReset={() => set({ volume: 1 })} />
          <Check checked={clip.muted} onChange={(muted) => set({ muted })}>
            Sem som
          </Check>
          {replaced && <p className="hint">A trilha está no lugar do som dos trechos.</p>}
        </>
      ) : (
        <p className="hint">Este vídeo não tem som.</p>
      )}
      <div className="button-row">
        <button className="button" onClick={rotate(-1)} aria-label="Girar para a esquerda" title="Shift+R">
          <RotateCcw size={15} aria-hidden /> Girar
        </button>
        <button className="button" onClick={rotate(1)} aria-label="Girar para a direita" title="R">
          <RotateCw size={15} aria-hidden />
        </button>
        <button className="button" aria-pressed={cropping} onClick={toggleCrop} title="C">
          <CropIcon size={15} aria-hidden /> {cropping ? 'Concluir' : 'Recortar'}
        </button>
      </div>
      {(cropping || clip.crop) && (
        <div className="chips" role="group" aria-label="Forma do recorte">
          {SHAPES.map(({ name, ratio: value }) => (
            <button key={name} className="chip" onClick={ratio(value)}>
              {name}
            </button>
          ))}
          <button className="chip" disabled={!clip.crop} onClick={() => set({ crop: null })}>
            Inteiro
          </button>
        </div>
      )}
      <p className="hint">Dura {formatNumber(lengthOf(clip))} s no vídeo pronto.</p>
      <Remove>Apagar o trecho</Remove>
    </>
  );
}

function TextPanel({ item }: { item: TextItem }) {
  const set = (changes: Partial<TextItem>, what = '') => change((project) => updateText(project, item.id, changes), what && `${what}-${item.id}`);
  return (
    <>
      <h2>Texto</h2>
      <div className="fields">
        <label>
          O que diz
          <textarea rows={3} maxLength={LIMITS.text} value={item.text} onChange={(event) => set({ text: event.target.value }, 'text')} />
        </label>
      </div>
      <div className="fields pair">
        <MomentField label="Aparece em" value={item.start} onChange={(start) => set({ start })} />
        <MomentField label="Some em" value={item.end} onChange={(end) => set({ end })} />
        <label>
          Letra
          <select value={item.font} onChange={(event) => set({ font: event.target.value as TextItem['font'] })}>
            {FONTS.map((font) => (
              <option key={font}>{font}</option>
            ))}
          </select>
        </label>
        <label>
          Cor
          <input type="color" value={item.color} onChange={(event) => set({ color: event.target.value }, 'color')} />
        </label>
      </div>
      <Slider label="Tamanho" value={item.size} min={0.02} max={0.3} step={0.005} text={percent(item.size)} onChange={(size) => set({ size }, 'size')} onReset={() => set({ size: 0.08 })} />
      <Slider label="Da esquerda para a direita" value={item.x} min={0} max={1} step={0.01} text={percent(item.x)} onChange={(x) => set({ x }, 'x')} onReset={() => set({ x: 0.5 })} />
      <Slider label="De cima para baixo" value={item.y} min={0} max={1} step={0.01} text={percent(item.y)} onChange={(y) => set({ y }, 'y')} onReset={() => set({ y: 0.85 })} />
      <Check checked={item.bold} onChange={(bold) => set({ bold })}>
        Negrito
      </Check>
      <Check checked={item.box} onChange={(box) => set({ box })}>
        Fundo escuro
      </Check>
      <p className="hint">Também dá para arrastar o texto sobre o vídeo.</p>
      <Remove>Apagar o texto</Remove>
    </>
  );
}

function SoundPanel({ project }: { project: Project }) {
  const track = project.soundtrack!;
  const media = useEditor((state) => state.media[track.media]);
  const set = (changes: Partial<typeof track>, what = '') => change((old) => ({ ...old, soundtrack: { ...track, ...changes } }), what);
  return (
    <>
      <h2>Trilha</h2>
      <p className="muted clip-file">{media?.name}</p>
      <Slider label="Volume" value={track.volume} min={0} max={LIMITS.volume.max} step={0.05} text={percent(track.volume)} onChange={(volume) => set({ volume }, 'sound-volume')} onReset={() => set({ volume: 1 })} />
      <div className="fields">
        <MomentField label="Começar a música em" value={track.offset} onChange={(offset) => set({ offset: Math.min(offset, Math.max(0, (media?.duration ?? 0) - 0.1)) })} />
      </div>
      <Check checked={track.replace} onChange={(replace) => set({ replace })}>
        No lugar do som dos trechos
      </Check>
      <Check checked={track.fade} onChange={(fade) => set({ fade })}>
        Diminuir no final
      </Check>
      {media && media.duration - track.offset < durationOf(project) && <p className="hint">Ela é mais curta que o vídeo e recomeça até o fim dele.</p>}
      <button className="button" onClick={pickSound}>
        Trocar o arquivo
      </button>
      <Remove>Tirar a trilha</Remove>
    </>
  );
}

function ProjectPanel({ project }: { project: Project }) {
  const clip = project.clips[0];
  const video = useEditor((state) => (clip ? state.media[clip.media]?.video : undefined));
  const first = clip && video ? turned(video, clip) : null;
  const shapes: { name: string; size: Size }[] = [
    ...(first ? [{ name: 'Igual ao primeiro vídeo', size: fitWithin(first, 2160) }] : []),
    { name: 'Deitado, 16:9', size: { width: 1920, height: 1080 } },
    { name: 'Em pé, 9:16', size: { width: 1080, height: 1920 } },
    { name: 'Quadrado', size: { width: 1080, height: 1080 } },
    { name: 'Retrato, 4:5', size: { width: 1080, height: 1350 } },
  ];
  const now = shapes.findIndex(({ size }) => sameSize(size, project));
  return (
    <>
      <h2>Projeto</h2>
      <div className="fields">
        <label>
          Forma
          <select value={now} onChange={(event) => change((old) => ({ ...old, ...shapes[Number(event.target.value)]!.size }))}>
            {now < 0 && <option value={-1}>{`${project.width} × ${project.height}`}</option>}
            {shapes.map(({ name, size }, index) => (
              <option key={name} value={index}>
                {`${name} (${size.width} × ${size.height})`}
              </option>
            ))}
          </select>
        </label>
        <label>
          Quadros por segundo
          <select value={project.fps} onChange={(event) => change((old) => ({ ...old, fps: Number(event.target.value) as ProjectRate }))}>
            {PROJECT_RATES.map((rate) => (
              <option key={rate}>{rate}</option>
            ))}
          </select>
        </label>
      </div>
      <p className="hint">Escolha um trecho, um texto ou a trilha para ver o que dá para mudar.</p>
    </>
  );
}

const sameSize = (a: Size, b: Size) => a.width === b.width && a.height === b.height;

/** What can be changed in what is selected. */
export function Inspector({ project }: { project: Project }) {
  const selection = useEditor((state) => state.selection);
  const clip = selection?.kind === 'clip' ? project.clips.find(({ id }) => id === selection.id) : undefined;
  const text = selection?.kind === 'text' ? project.texts.find(({ id }) => id === selection.id) : undefined;
  return (
    <aside className="inspector" aria-label="Ajustes">
      {clip ? <ClipPanel key={clip.id} clip={clip} /> : text ? <TextPanel key={text.id} item={text} /> : selection?.kind === 'sound' && project.soundtrack ? <SoundPanel project={project} /> : <ProjectPanel project={project} />}
    </aside>
  );
}
