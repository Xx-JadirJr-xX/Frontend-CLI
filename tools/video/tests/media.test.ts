import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { addClips, emptyProject } from '@tool/shared/edit';
import { playsAsItIs } from '@tool/shared/media';
import { readProbe } from '@tool/main/ffmpeg/probe';
import { Ffmpeg } from '@tool/main/ffmpeg/run';
import { Library } from '@tool/main/media/library';
import { Previews } from '@tool/main/media/previews';
import { Projects } from '@tool/main/projects';
import * as valid from '@tool/main/validation';
import { programFile } from '@tool/main/ffmpeg/run';
import { ensureFfmpeg, hasFfmpeg, SOURCE } from '../scripts/ffmpeg.mjs';
import { ffmpeg, infoOf, make, programs, sample, workFolder, workshop } from './samples';

vi.mock('electron', () => ({ protocol: {} }));
const { answerMedia, readRange } = await import('@tool/main/media/protocol');

const folder = workFolder();
const video = sample(join(folder, 'praia.mp4'), { seconds: 2 });

describe.runIf(process.platform === 'win32')('FFmpeg que vem junto', () => {
  it('fica só na pasta da ferramenta, venha de onde vier', () => {
    // The build used to bring a second one, to the folder above.
    expect(readFileSync(join(__dirname, '..', 'electron.vite.config.ts'), 'utf8')).toContain("ensureFfmpeg(join(__dirname, 'ffmpeg'))");
    expect(existsSync(join(__dirname, '../../ffmpeg'))).toBe(false);
  });

  it('é a versão escolhida e vem com a licença e o endereço do código', async () => {
    await ensureFfmpeg();
    expect(hasFfmpeg()).toBe(true);
    expect(execFileSync(join(programs, 'ffmpeg.exe'), ['-version'], { encoding: 'utf8' })).toContain(`ffmpeg version ${SOURCE.version}-`);
    expect(readFileSync(join(programs, 'LICENSE.txt'), 'utf8')).toMatch(/GNU GENERAL PUBLIC LICENSE\s+Version 3/);
    expect(readFileSync(join(programs, 'LEIA-ME.txt'), 'utf8')).toContain('https://ffmpeg.org/releases/ffmpeg-');
  });

  it('atualiza o aviso de quem já o tinha, sem baixar de novo', async () => {
    const mine = join(folder, 'ffmpeg-pronto');
    mkdirSync(mine);
    for (const name of ['ffmpeg.exe', 'ffprobe.exe', 'LICENSE.txt', 'README.txt', 'LEIA-ME.txt']) writeFileSync(join(mine, name), 'antigo');
    writeFileSync(join(mine, 'origem.json'), JSON.stringify(SOURCE));
    await ensureFfmpeg(mine);
    expect(readFileSync(join(mine, 'LEIA-ME.txt'), 'utf8')).toContain('Código-fonte correspondente');
    expect(readFileSync(join(mine, 'ffmpeg.exe'), 'utf8')).toBe('antigo');
  });
});

describe('leitura dos arquivos', () => {
  it('entende capas, pixels que não são quadrados e quadros por segundo que faltam', () => {
    const stream = { codec_type: 'video', codec_name: 'h264', width: 720, height: 576 };
    expect(readProbe({ streams: [{ ...stream, sample_aspect_ratio: '64:45', avg_frame_rate: '0/0', r_frame_rate: '25/1' }], format: { duration: '3.5' } }, 9)).toMatchObject({ duration: 3.5, video: { width: 1024, height: 576, fps: 25 } });
    expect(readProbe({ streams: [{ ...stream, disposition: { attached_pic: 1 } }, { codec_type: 'audio', codec_name: 'mp3', channels: 2 }], format: {} }, 9).video).toBeNull();
  });

  it('descobre a duração de uma gravação que não diz', async () => {
    const file = join(folder, 'gravação.webm');
    writeFileSync(file, execFileSync(join(programs, programFile('ffmpeg')), ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=160x90:rate=30:duration=1.5', '-c:v', 'libvpx-vp9', '-f', 'webm', '-']));
    expect((await infoOf(file)).duration).toBeCloseTo(1.5, 0);
  });

  it('recusa imagens, pastas e textos, dizendo por quê, e aceita os outros', async () => {
    const image = join(folder, 'foto.png');
    make(['-f', 'lavfi', '-i', 'color=red:size=16x16', '-frames:v', '1', image]);
    const { added, refused } = await new Library(ffmpeg).add([image, folder, join(folder, 'não existe.mp4'), video]);
    expect(added.map(({ name }) => name)).toEqual(['praia.mp4']);
    expect(refused.map(({ reason }) => reason.slice(0, 14))).toEqual(['É uma imagem, ', 'Não é um arqui', expect.any(String)]);
  });

  it('o mesmo arquivo fica com o mesmo número', async () => {
    // Linux tells upper case from lower case in the name of a file.
    const again = process.platform === 'win32' ? video.toUpperCase() : video;
    const library = new Library(ffmpeg);
    const [first] = (await library.add([video])).added;
    expect((await library.add([again])).added[0]!.id).toBe(first!.id);
    expect(() => library.get(crypto.randomUUID())).toThrow('não está mais aberto');
  });
});

describe('protocolo dos vídeos', () => {
  const find = (_: string, id: string) => (id === 'sim' ? video : null);
  const ask = (address: string, range?: string) => answerMedia(new Request(address, { headers: range ? { range } : {} }), find);
  const whole = readFileSync(video);

  it('entrega partes do arquivo', async () => {
    const part = await ask('midia://arquivo/sim', 'bytes=10-19');
    expect(part.status).toBe(206);
    expect(part.headers.get('content-range')).toBe(`bytes 10-19/${whole.length}`);
    expect(Buffer.from(await part.arrayBuffer()).equals(whole.subarray(10, 20))).toBe(true);
    const all = await ask('midia://arquivo/sim');
    expect(all.status).toBe(200);
    expect(Buffer.from(await all.arrayBuffer()).equals(whole)).toBe(true);
    expect((await ask('midia://arquivo/sim', `bytes=${whole.length}-`)).status).toBe(416);
  });

  it('só entrega o que foi escolhido', async () => {
    for (const address of ['midia://arquivo/nao', 'midia://arquivo/..%2F..%2Fsegredo.txt', 'midia://arquivo/C:/Windows/win.ini']) expect((await ask(address)).status).toBe(404);
  });

  it('lê os pedidos de partes', () => {
    expect(readRange('bytes=-5', 100)).toEqual({ start: 95, end: 99 });
    expect(readRange('bytes=5-', 100)).toEqual({ start: 5, end: 99 });
    expect(readRange('bytes=5-900', 100)).toEqual({ start: 5, end: 99 });
    expect(readRange('bytes=9-5', 100)).toBeNull();
  });
});

describe('prévia', () => {
  it('faz as tiras uma de cada vez, com muitos vídeos', async () => {
    let [now, most] = [0, 0];
    const counting = Object.assign(new Ffmpeg(programs), {
      run: async (args: string[]) => {
        most = Math.max(most, (now += 1));
        await ffmpeg.run(args).finally(() => (now -= 1));
      },
    });
    const library = new Library(ffmpeg);
    const { added } = await library.add(['1', '2', '3', '4'].map((name) => sample(join(folder, `tira ${name}.mp4`), { seconds: 0.5, sound: false })));
    const previews = new Previews(join(folder, 'tiras'), library, counting, workshop(folder).encoders, () => {});
    await Promise.all(added.map(({ id }) => previews.strip(id)));
    expect(most).toBe(1);
  });

  it('faz uma cópia leve do que o Chromium não toca, uma vez só', async () => {
    const old = join(folder, 'antigo.avi');
    make(['-i', video, '-c:v', 'mpeg4', '-c:a', 'mp3', old]);
    const library = new Library(ffmpeg);
    const { added } = await library.add([old, video]);
    const progress: number[] = [];
    const place = join(folder, 'previas');
    const previews = new Previews(place, library, ffmpeg, workshop(folder).encoders, (_, done) => progress.push(done));
    expect(await previews.prepare(added[1]!.id, false)).toBe(`midia://arquivo/${added[1]!.id}`);
    const [first, second] = await Promise.all([previews.prepare(added[0]!.id, false), previews.prepare(added[0]!.id, false)]);
    expect([first, second]).toEqual(Array(2).fill(`midia://previa/${added[0]!.id}`));
    const copy = previews.find('previa', added[0]!.id)!;
    const info = await infoOf(copy);
    expect(playsAsItIs(info)).toBe(true);
    // The FFmpeg of Ubuntu 22.04 counts the silence that AAC puts at the start.
    expect(Math.abs(info.duration - 2)).toBeLessThan(0.1);
    expect(progress.length).toBeGreaterThan(0);
    // One that should play and did not.
    expect(await previews.prepare(added[1]!.id, true)).toBe(`midia://previa/${added[1]!.id}`);

    const strip = await previews.strip(added[1]!.id);
    expect(strip.frames).toBe(16);
    expect(existsSync(previews.find('tira', added[1]!.id)!)).toBe(true);
    expect(previews.find('arquivo', crypto.randomUUID())).toBeNull();

    writeFileSync(join(place, 'parcial-0a0b0c0d.mp4'), 'metade');
    writeFileSync(join(place, 'antiga.mp4'), 'de outro dia');
    // In the middle of the work, a half may be someone's.
    await previews.tidy(false, 1);
    expect(readdirSync(place).filter((name) => name.startsWith('parcial-'))).toHaveLength(1);
    // Over the limit goes what the open project does not show.
    expect(existsSync(join(place, 'antiga.mp4'))).toBe(false);
    expect(existsSync(copy)).toBe(true);
    await previews.tidy(true);
    expect(readdirSync(place).filter((name) => name.startsWith('parcial-'))).toEqual([]);
  });
});

describe('projetos', () => {
  const place = join(folder, 'projetos');

  it('guarda os cortes e onde está o vídeo, sem copiá-lo, e abre de novo', async () => {
    const library = new Library(ffmpeg);
    const { added } = await library.add([video]);
    const project = addClips(emptyProject('Férias'), added);
    const projects = new Projects(place, library, ffmpeg);
    await Promise.all([projects.save(project), projects.save({ ...project, name: 'Férias 2026' })]);
    expect(readdirSync(place)).toEqual([`${project.id}.json`]);
    // Another run, which knows nothing.
    const again = new Projects(place, new Library(ffmpeg), ffmpeg);
    expect(await again.list()).toMatchObject([{ id: project.id, name: 'Férias 2026', clips: 1 }]);
    expect(await again.open(project.id)).toMatchObject({ project: { name: 'Férias 2026', clips: project.clips }, missing: [], media: [{ id: added[0]!.id, name: 'praia.mp4' }] });
  });

  it('acha os vídeos que mudaram de pasta, todos de uma vez, e recusa um mais curto', async () => {
    const [before, after] = [join(folder, 'antes'), join(folder, 'depois')];
    mkdirSync(before);
    const library = new Library(ffmpeg);
    const { added } = await library.add(['a.mp4', 'b.mp4'].map((name) => sample(join(before, name), { seconds: 1, sound: false })));
    const project = addClips(emptyProject('Mudança'), added);
    await new Projects(place, library, ffmpeg).save(project);
    renameSync(before, after);
    const projects = new Projects(place, new Library(ffmpeg), ffmpeg);
    const ids = added.map(({ id }) => id);
    expect((await projects.open(project.id)).missing).toEqual(ids);
    const short = sample(join(folder, 'curtinho.mp4'), { seconds: 0.3, sound: false });
    await expect(projects.relocate(project.id, ids[0]!, short)).rejects.toThrow('mais curto');
    // The other one has only the same name there, and stays missing.
    const real = join(after, 'b.mp4');
    renameSync(real, `${real}.guardado`);
    writeFileSync(real, 'outra coisa');
    expect((await projects.relocate(project.id, ids[0]!, join(after, 'a.mp4'))).missing).toEqual([ids[1]]);
    renameSync(`${real}.guardado`, real);
    const found = await projects.relocate(project.id, ids[1]!, real);
    expect(found.missing).toEqual([]);
    expect(found.media.map(({ folder: where }) => where)).toEqual([after, after]);
  });

  it('o que foi editado enquanto se procurava um vídeo não se perde', async () => {
    const library = new Library(ffmpeg);
    const { added } = await library.add([video]);
    const project = addClips(emptyProject('Corrida'), added);
    const projects = new Projects(place, library, ffmpeg);
    await projects.save(project);
    const copy = join(folder, 'praia em outro lugar.mp4');
    copyFileSync(video, copy);
    const looking = projects.relocate(project.id, added[0]!.id, copy);
    await projects.save({ ...project, name: 'Editado depois' });
    expect(await looking).toMatchObject({ project: { name: 'Editado depois' }, media: [{ name: 'praia em outro lugar.mp4' }] });
    // And the next save does not bring the old place back.
    await projects.save({ ...project, name: 'De novo' });
    expect((await projects.open(project.id)).media[0]!.name).toBe('praia em outro lugar.mp4');
  });

  it('um vídeo que outro programa trocou por um que não serve conta como sumido', async () => {
    const file = join(folder, 'trocado.mp4');
    copyFileSync(video, file);
    const library = new Library(ffmpeg);
    const { added } = await library.add([file]);
    const projects = new Projects(place, library, ffmpeg);
    const project = addClips(emptyProject('Trocado'), added);
    await projects.save(project);
    make(['-f', 'lavfi', '-i', 'sine=duration=5', '-c:a', 'aac', file]);
    expect((await projects.open(project.id)).missing).toEqual([added[0]!.id]);
  });

  it('um arquivo danificado não esconde os outros nem é apagado', async () => {
    writeFileSync(join(place, 'estragado.json'), '{"v":1');
    expect((await new Projects(place, new Library(ffmpeg), ffmpeg).list()).length).toBe(4);
    expect(existsSync(join(place, 'estragado.json'))).toBe(true);
    rmSync(join(place, 'estragado.json'));
  });
});

describe('o que vem da página', () => {
  const project = addClips(emptyProject('p'), [{ id: crypto.randomUUID(), duration: 3, video: { width: 100, height: 100, fps: 30 } } as never]);
  it('aceita um projeto e recusa o que não faz sentido', () => {
    expect(valid.project.parse(project)).toEqual(project);
    const [clip] = project.clips;
    for (const wrong of [{ start: 5 }, { speed: 0 }, { speed: Infinity }, { rotation: 45 }, { media: '..\\x' }, { crop: { x: 0.9, y: 0, width: 0.5, height: 1 } }]) {
      expect(valid.project.safeParse({ ...project, clips: [{ ...clip, ...wrong }] }).success).toBe(false);
    }
    expect(valid.project.safeParse({ ...project, id: '../fora' }).success).toBe(false);
    expect(valid.textImages.safeParse([{ id: clip!.id, png: new Uint8Array([1, 2, 3]) }]).success).toBe(false);
  });
});
