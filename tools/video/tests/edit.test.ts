import { describe, expect, it } from 'vitest';
import * as edit from '@tool/shared/edit';
import type { Media } from '@tool/shared/media';
import type { Project } from '@tool/shared/project';

const media = (id: string, duration: number, width = 1920, height = 1080, fps = 29.97): Media => ({ id, duration, size: 1, format: 'mp4', name: `${id}.mp4`, folder: '', audio: null, video: { codec: 'h264', width, height, fps, pixelFormat: 'yuv420p', hdr: false } });
const project = edit.addClips(edit.emptyProject('p'), [media('a', 10), media('b', 4)]);
const spans = ({ clips }: Project) => clips.map(({ media: id, start, end }) => [id, start, end]);

describe('edição', () => {
  it('o primeiro vídeo dá a forma do projeto', () => {
    expect(project).toMatchObject({ width: 1920, height: 1080, fps: 30 });
    expect(edit.addClips(edit.emptyProject('p'), [media('c', 1, 1080, 1921, 23.976)])).toMatchObject({ width: 1080, height: 1922, fps: 24 });
    expect(edit.addClips(project, [media('c', 1, 100, 100)])).toMatchObject({ width: 1920 });
    // A sound is not a clip.
    expect(edit.addClips(project, [{ ...media('d', 3), video: null }])).toBe(project);
  });

  it('divide no cursor, e não nas bordas', () => {
    expect(spans(edit.splitAt(project, 12))).toEqual([['a', 0, 10], ['b', 0, 2], ['b', 2, 4]]);
    for (const time of [0, 10, 14, 99]) expect(edit.splitAt(project, time)).toBe(project);
    const fast = edit.updateClip(project, project.clips[0]!.id, { speed: 2 });
    expect(spans(edit.splitAt(fast, 1))[0]).toEqual(['a', 0, 2]);
  });

  it('apara as pontas até o cursor e nunca além do arquivo', () => {
    const [a] = project.clips;
    expect(spans(edit.trimTo(project, 3, 'start'))[0]).toEqual(['a', 3, 10]);
    expect(spans(edit.trimTo(project, 3, 'end'))[0]).toEqual(['a', 0, 3]);
    expect(spans(edit.trimClip(project, a!.id, 'end', 50, 10))[0]).toEqual(['a', 0, 10]);
    const [clip] = edit.trimClip(project, a!.id, 'start', 50, 10).clips;
    expect(edit.lengthOf(clip!)).toBeCloseTo(1 / 30);
  });

  it('reordena, duplica e apaga', () => {
    const [a, b] = project.clips;
    expect(spans(edit.moveClip(project, b!.id, 0)).map(([id]) => id)).toEqual(['b', 'a']);
    expect(edit.moveClip(project, a!.id, 0)).toBe(project);
    const twice = edit.duplicateClip(project, a!.id);
    expect(twice.clips).toHaveLength(3);
    expect(twice.clips[1]!.id).not.toBe(a!.id);
    expect(edit.removeClip(project, a!.id).clips).toEqual([b]);
  });

  it('o recorte gira junto com o vídeo, e quatro voltas não mudam nada', () => {
    const id = project.clips[0]!.id;
    const cut = edit.updateClip(project, id, { crop: { x: 0.1, y: 0.2, width: 0.3, height: 0.4 } });
    const once = edit.rotateClip(cut, id, 1).clips[0]!;
    expect(once.rotation).toBe(90);
    expect(once.crop!.x).toBeCloseTo(0.4);
    expect(once.crop!.y).toBeCloseTo(0.1);
    let around = cut;
    for (let turn = 0; turn < 4; turn += 1) around = edit.rotateClip(around, id, turn % 2 ? -1 : 1);
    expect(around.clips[0]!.rotation).toBe(0);
    expect(around.clips[0]!.crop!.x).toBeCloseTo(0.1);
    expect(edit.updateClip(cut, id, { crop: { x: 0, y: 0, width: 1, height: 1 } }).clips[0]!.crop).toBeNull();
  });

  it('um texto fica dentro do vídeo e sempre dura alguma coisa', () => {
    const { project: next, id } = edit.addText(project, 13.9);
    expect(next.texts[0]).toMatchObject({ start: 13.5, end: 14 });
    const changed = edit.updateText(next, id, { end: 1, x: 7 }).texts[0]!;
    expect(changed.end).toBeGreaterThan(changed.start);
    expect(changed.x).toBe(1);
  });

  it('nenhuma edição deixa um trecho com menos de um quadro', () => {
    const id = project.clips[0]!.id;
    const tiny = edit.trimClip(project, id, 'end', 0, 10);
    for (const next of [edit.updateClip(tiny, id, { speed: 4 }), edit.trimClip(edit.updateClip(project, id, { speed: 4 }), id, 'end', 0, 10), edit.trimTo(project, 0.001, 'end'), edit.trimTo(project, 9.999, 'start')]) {
      expect(edit.lengthOf(next.clips[0]!)).toBeGreaterThan(1 / 30 - 1e-9);
    }
  });

  it('a trilha diminui no final como no vídeo pronto', () => {
    const track = { volume: 0.8, fade: true };
    expect(edit.trackVolume(track, 7, 10)).toBe(0.8);
    expect(edit.trackVolume(track, 9, 10)).toBeCloseTo(0.4);
    expect(edit.trackVolume(track, 10, 10)).toBe(0);
    expect(edit.trackVolume({ ...track, fade: false }, 10, 10)).toBe(0.8);
  });

  it('sabe qual trecho está na tela', () => {
    expect(edit.clipAt(project, 9.99)?.index).toBe(0);
    expect(edit.clipAt(project, 10)?.index).toBe(1);
    expect(edit.clipAt(project, 14)?.index).toBe(1);
    expect(edit.clipAt({ clips: [] }, 0)).toBeNull();
  });
});
