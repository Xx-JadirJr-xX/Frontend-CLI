import { basename, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { addClips, durationOf, emptyProject, moveClip, rotateClip, splitAt, trimClip, updateClip } from '@tool/shared/edit';
import type { Media } from '@tool/shared/media';
import { placeInFrame } from '@tool/shared/layout';
import type { ExportSettings, Project, TextItem } from '@tool/shared/project';
import { planPieces } from '@tool/main/export/args';
import { exportation } from '@tool/main/export/run';
import { context, countFrames, infoOf, loudness, make, partialsIn, pixel, sample, workFolder, workshop } from './samples';

const folder = workFolder();
const options: ExportSettings = { format: 'mp4', codec: 'h264', resolution: null, quality: 'medium', hardware: false };

const files = new Map<string, { path: string; info: Awaited<ReturnType<typeof infoOf>> }>();
async function media(path: string): Promise<Media> {
  const id = crypto.randomUUID();
  const info = await infoOf(path);
  files.set(id, { path, info });
  return { ...info, id, name: basename(path), folder };
}
/** One colour and one tone. */
function plain(name: string, color: string, { seconds = 1, size = '320x180', fps = 30, sound = true } = {}): string {
  const file = join(folder, name);
  make(['-f', 'lavfi', '-i', `color=${color}:size=${size}:rate=${fps}:duration=${seconds}`, ...(sound ? ['-f', 'lavfi', '-i', `sine=frequency=440:duration=${seconds}`] : []), '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', file]);
  return file;
}
async function run(project: Project, changes: Partial<ExportSettings> = {}, texts: Parameters<typeof exportation>[1]['texts'] = []) {
  const job = context();
  const { file } = await exportation(workshop(folder), { project, settings: { ...options, ...changes }, texts, fileOf: (id) => files.get(id)!, folder }).run(job);
  expect(partialsIn(folder)).toEqual([]);
  return { file, info: await infoOf(file), job };
}
const isRed = ([r, g, b]: number[]) => r! > 180 && g! < 80 && b! < 80;
const isBlue = ([r, g, b]: number[]) => b! > 180 && r! < 80 && g! < 80;
const isBlack = (color: number[]) => Math.max(...color) < 30;

describe('plano dos trechos', () => {
  it('arredonda na linha do tempo, e a soma não se afasta', () => {
    const clip = { ...addClips(emptyProject('p'), [{ id: 'a', duration: 10, video: { width: 320, height: 180, fps: 30 } } as Media]).clips[0]!, start: 0, end: 0.05 };
    const pieces = planPieces({ fps: 30, texts: [], clips: Array.from({ length: 100 }, () => clip) });
    expect(pieces.reduce((sum, { frames }) => sum + frames, 0)).toBe(150);
  });

  it('um texto que passa por dois trechos aparece nos dois, no tempo de cada um', () => {
    const [clip] = addClips(emptyProject('p'), [{ id: 'a', duration: 2, video: { width: 320, height: 180, fps: 30 } } as Media]).clips;
    const pieces = planPieces({ fps: 30, clips: [clip!, clip!, clip!], texts: [{ id: 't', start: 1, end: 3 }] });
    expect(pieces.map(({ texts }) => texts.map(({ from, to }) => [from, to]))).toEqual([[[1, 3]], [[-1, 1]], []]);
  });

  it('gira, recorta e centraliza com as contas da prévia', () => {
    const frame = { width: 1920, height: 1080 };
    expect(placeInFrame({ width: 1080, height: 1920 }, { rotation: 0, crop: null }, frame).target).toEqual({ x: 656, y: 0, width: 608, height: 1080 });
    expect(placeInFrame({ width: 1080, height: 1920 }, { rotation: 90, crop: null }, frame).target).toEqual({ x: 0, y: 0, ...frame });
    expect(placeInFrame({ width: 400, height: 200 }, { rotation: 0, crop: { x: 0.5, y: 0, width: 0.5, height: 1 } }, frame)).toEqual({ crop: { x: 200, y: 0, width: 200, height: 200 }, target: { x: 420, y: 0, width: 1080, height: 1080 } });
  });
});

describe('exportação', () => {
  it('une trechos de arquivos diferentes, na ordem, com o número exato de quadros', async () => {
    const red = await media(plain('vermelho.mp4', 'red'));
    const blue = await media(plain('azul.mp4', 'blue', { size: '180x320', fps: 25, sound: false }));
    let project = addClips(emptyProject('Dois: vídeos'), [red, blue]);
    project = moveClip(project, project.clips[0]!.id, 1);
    const { file, info } = await run(project);
    expect(basename(file)).toBe('Dois vídeos.mp4');
    expect(info).toMatchObject({ video: { codec: 'h264', width: 320, height: 180, fps: 30 }, audio: { codec: 'aac' } });
    expect(countFrames(file)).toBe(60);
    expect(info.duration).toBeCloseTo(2, 1);
    // The tall one is in the middle, with black at its sides.
    expect(isBlue(pixel(file, 0.5, 160, 90))).toBe(true);
    expect(isBlack(pixel(file, 0.5, 20, 90))).toBe(true);
    expect(isRed(pixel(file, 1.5, 20, 90))).toBe(true);
    // The first has no sound.
    expect(loudness(file, 0, 0.9)).toBeLessThan(-80);
    expect(loudness(file, 1.1, 0.8)).toBeGreaterThan(-40);
  });

  it('corta, divide, apaga o meio e muda a velocidade', async () => {
    const source = await media(sample(join(folder, 'corte.mp4'), { seconds: 4 }));
    let project = addClips(emptyProject('Cortes'), [source]);
    project = splitAt(splitAt(project, 1), 3);
    project = { ...project, clips: project.clips.toSpliced(1, 1) };
    project = updateClip(project, project.clips[0]!.id, { speed: 0.5 });
    project = updateClip(project, project.clips[1]!.id, { speed: 4 });
    expect(durationOf(project)).toBeCloseTo(2.25);
    const { file, info } = await run(project);
    expect(countFrames(file)).toBe(68);
    expect(info.duration).toBeCloseTo(2.25, 1);
  });

  it('o som continua junto da imagem depois de muitos cortes', async () => {
    // A white flash and a beep at the same time, once a second.
    const file = join(folder, 'claquete.mp4');
    make(['-f', 'lavfi', '-i', "color=black:size=160x90:rate=30:duration=6,geq=lum='if(lt(mod(T,1),0.1),235,16)':cb=128:cr=128", '-f', 'lavfi', '-i', "aevalsrc='if(lt(mod(t,1),0.1),0.8*sin(2*PI*1000*t),0)':duration=6:sample_rate=48000", '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', file]);
    let project = addClips(emptyProject('Claquete'), [await media(file)]);
    for (let time = 0.37; time < 5.9; time += 0.37) project = splitAt(project, time);
    expect(project.clips.length).toBeGreaterThan(14);
    const { file: result } = await run(project);
    expect(countFrames(result)).toBe(180);
    for (const second of [1, 3, 5]) {
      expect(pixel(result, second + 0.04, 80, 45)[0]).toBeGreaterThan(200);
      expect(pixel(result, second - 0.05, 80, 45)[0]).toBeLessThan(40);
      expect(loudness(result, second, 0.1)).toBeGreaterThan(-15);
      expect(loudness(result, second - 0.15, 0.1)).toBeLessThan(-45);
    }
  });

  it('gira e recorta', async () => {
    const file = join(folder, 'metades.mp4');
    make(['-f', 'lavfi', '-i', 'color=red:size=320x180:rate=30:duration=0.5', '-vf', 'drawbox=x=160:w=160:h=180:color=blue:t=fill', '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', file]);
    const source = await media(file);
    const project = addClips(emptyProject('Girado'), [source]);
    const turned = await run(rotateClip(project, project.clips[0]!.id, 1));
    // The left side goes up.
    expect(isRed(pixel(turned.file, 0.2, 160, 30))).toBe(true);
    expect(isBlue(pixel(turned.file, 0.2, 160, 150))).toBe(true);
    const cropped = await run(updateClip(project, project.clips[0]!.id, { crop: { x: 0.5, y: 0, width: 0.5, height: 0.5 } }));
    expect(isBlue(pixel(cropped.file, 0.2, 40, 90))).toBe(true);
    expect(isBlue(pixel(cropped.file, 0.2, 280, 90))).toBe(true);
  });

  it('põe um texto só enquanto ele dura, e troca o som por uma trilha que se repete', async () => {
    const image = join(folder, 'texto.png');
    make(['-f', 'lavfi', '-i', 'color=white@0:size=320x180,format=rgba', '-vf', 'drawbox=x=100:y=60:w=120:h=60:color=white@1:t=fill:replace=1', '-frames:v', '1', image]);
    const { readFileSync } = await import('node:fs');
    const music = join(folder, 'música.wav');
    make(['-f', 'lavfi', '-i', 'sine=frequency=880:duration=0.6', music]);
    const text: TextItem = { id: crypto.randomUUID(), text: 'oi', start: 0.5, end: 1.5, x: 0.5, y: 0.5, size: 0.1, font: 'Arial', bold: false, color: '#ffffff', box: false };
    let project = addClips(emptyProject('Texto'), [await media(plain('fundo.mp4', 'red', { sound: false }))]);
    project = { ...project, clips: [...project.clips, { ...project.clips[0]!, id: crypto.randomUUID() }], texts: [text], soundtrack: { media: (await media(music)).id, volume: 1, offset: 0, replace: true, fade: true } };
    const { file } = await run(project, {}, [{ id: text.id, png: readFileSync(image) }]);
    expect(isRed(pixel(file, 0.3, 160, 90))).toBe(true);
    for (const time of [0.6, 1.4]) expect(Math.min(...pixel(file, time, 160, 90))).toBeGreaterThan(200);
    expect(isRed(pixel(file, 1.7, 160, 90))).toBe(true);
    expect(loudness(file, 1, 0.4)).toBeGreaterThan(-35);
    // Fades away.
    expect(loudness(file, 1.9, 0.1)).toBeLessThan(loudness(file, 1, 0.4) - 6);
  });

  it('soma a trilha ao som dos trechos, e silenciar tira só o trecho', async () => {
    const source = await media(plain('com som.mp4', 'red'));
    let project = addClips(emptyProject('Soma'), [source, source]);
    project = updateClip(project, project.clips[0]!.id, { muted: true });
    const { file } = await run(project);
    expect(loudness(file, 0, 0.9)).toBeLessThan(-80);
    expect(loudness(file, 1.1, 0.8)).toBeGreaterThan(-40);
    const louder = await run({ ...project, soundtrack: { media: source.id, volume: 2, offset: 0.2, replace: false, fade: false } });
    expect(loudness(louder.file, 0, 0.7)).toBeGreaterThan(-40);
  });

  it('exporta em WebM e em H.265, com outra resolução', async () => {
    const source = await media(sample(join(folder, 'grande.mp4'), { size: '640x360', seconds: 1 }));
    const project = addClips(emptyProject('Formatos'), [source, source]);
    expect((await run(project, { format: 'webm', resolution: 180 })).info).toMatchObject({ video: { codec: 'vp9', width: 320, height: 180 }, audio: { codec: 'opus' } });
    const { info, file } = await run(project, { format: 'mov', codec: 'h265' });
    expect(info).toMatchObject({ video: { codec: 'hevc', width: 640 } });
    expect(countFrames(file)).toBe(60);
  });

  it('um arquivo mais curto do que dizia fica preto no fim, com a duração certa', async () => {
    const source = await media(plain('curto.mp4', 'red'));
    const project = trimClip(addClips(emptyProject('Curto'), [source]), 'nenhum', 'end', 9, 9);
    project.clips[0]!.end = 2;
    const { file, info } = await run(project);
    expect(countFrames(file)).toBe(60);
    expect(info.duration).toBeCloseTo(2, 1);
  });
});
