import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { fitWithin, PRESETS } from '@tool/shared/convert';
import type { MediaInfo } from '@tool/shared/media';
import { budgetFor, conversionSteps } from '@tool/main/convert/args';
import { conversion } from '@tool/main/convert/run';
import { processor } from '@tool/main/ffmpeg/encoders';
import { Ffmpeg } from '@tool/main/ffmpeg/run';
import { context, ffmpeg, infoOf, make, partialsIn, pixel, programs, sample, settings, workFolder, workshop } from './samples';

const folder = workFolder();
const hd: MediaInfo = { duration: 60, size: 90_000_000, format: 'mov,mp4', video: { codec: 'h264', width: 1920, height: 1080, fps: 30, pixelFormat: 'yuv420p', hdr: false }, audio: { codec: 'aac', channels: 2 } };
const phone: MediaInfo = { ...hd, video: { ...hd.video!, width: 1080, height: 1920 } };
const place = { input: 'C:\\v\\a.mp4', output: 'saida.mp4', encoder: processor('h264') };

async function convert(path: string, changes: Parameters<typeof settings>[0], to: string | null = null, cards?: Parameters<typeof workshop>[1]) {
  const job = context();
  const { file, size } = await conversion(workshop(folder, cards), { path, info: await infoOf(path), folder: to }, settings(changes)).run(job);
  return { file, size, job, info: await infoOf(file) };
}

describe('argumentos da conversão', () => {
  it('limita o lado menor e nunca aumenta', () => {
    expect(fitWithin({ width: 1920, height: 1080 }, 720)).toEqual({ width: 1280, height: 720 });
    expect(fitWithin({ width: 1080, height: 1920 }, 720)).toEqual({ width: 720, height: 1280 });
    expect(fitWithin({ width: 640, height: 361 }, 1080)).toEqual({ width: 640, height: 362 });
  });

  it('só reduz os quadros por segundo quando o vídeo tem mais', () => {
    const filters = (fps: number | null) => conversionSteps(hd, settings({ fps }), place)[0]!.args.join(' ');
    expect(filters(24)).toContain('fps=24');
    expect(filters(60)).not.toContain('fps=');
  });

  it('o GIF escolhe as cores antes, em um comando separado', () => {
    const steps = conversionSteps(hd, settings({ format: 'gif', resolution: 360, fps: 12 }), { ...place, output: 'saida.gif' });
    expect(steps).toHaveLength(2);
    expect(steps[0]!.args.join(' ')).toContain('palettegen');
    expect(steps[1]!.args).toContain('-an');
  });

  it('o caminho do vídeo é um argumento inteiro, com o que tiver nele', () => {
    const input = `C:\\v\\-a "b" & c; 'd'.mp4`;
    const [step] = conversionSteps(hd, settings(), { ...place, input });
    expect(step!.args.filter((arg) => arg.includes('b'))).toContain(input);
  });

  it('com pouco espaço por segundo, diminui a imagem antes de estragá-la', () => {
    expect(budgetFor(hd, settings(), 64_000_000)).toMatchObject({ width: 1920, sound: 128_000 });
    expect(budgetFor(hd, settings(), 8_000_000).height).toBeLessThan(720);
    expect(budgetFor(phone, settings({ resolution: 720 }), 8_000_000).width).toBeLessThan(720);
    expect(() => budgetFor({ ...hd, duration: 7200 }, settings(), 5_000_000)).toThrow(/O mínimo é cerca de \d+ MB/);
  });
});

describe('conversão', () => {
  const source = sample(join(folder, 'origem.mov'), { size: '640x360', seconds: 2 });

  it('converte com a duração e a resolução pedidas, ao lado da original', async () => {
    const before = readFileSync(source);
    const { file, info, job, size } = await convert(source, { resolution: 180, fps: 15 });
    expect(basename(file)).toBe('origem - convertido.mp4');
    expect(info).toMatchObject({ video: { codec: 'h264', width: 320, height: 180, fps: 15 }, audio: { codec: 'aac' } });
    expect(info.duration).toBeCloseTo(2, 1);
    expect(size).toBe(statSync(file).size);
    expect(job.steps.at(-1)).toBe(1);
    expect(readFileSync(source).equals(before)).toBe(true);
    // The same again takes another name.
    const again = await convert(source, { resolution: 180, fps: 15 });
    expect(basename(again.file)).toBe('origem - convertido (2).mp4');
    expect(partialsIn(folder)).toEqual([]);
  });

  it.each([
    ['webm', { video: { codec: 'vp9' }, audio: { codec: 'opus' } }],
    ['mkv', { video: { codec: 'h264' }, audio: { codec: 'aac' } }],
    ['mov', { video: { codec: 'h264' }, audio: { codec: 'aac' } }],
    ['gif', { video: { codec: 'gif', width: 640 }, audio: null }],
    ['mp3', { video: null, audio: { codec: 'mp3' } }],
    ['m4a', { video: null, audio: { codec: 'aac' } }],
    ['wav', { video: null, audio: { codec: 'pcm_s16le' } }],
  ] as const)('converte para %s', async (format, expected) => {
    const { info } = await convert(source, { format });
    expect(info).toMatchObject(expected);
    expect(info.duration).toBeCloseTo(2, 0);
  });

  it('converte para H.265 e tira o som', async () => {
    const { info } = await convert(source, { codec: 'h265', sound: false });
    expect(info).toMatchObject({ video: { codec: 'hevc' }, audio: null });
  });

  it.each(PRESETS)('o destino "$name" funciona', async ({ settings: preset }) => {
    const { info } = await convert(source, { ...preset, hardware: false });
    expect(info.duration).toBeCloseTo(2, 0);
  });

  it('aceita nomes difíceis', async () => {
    const odd = join(folder, "nomes difíceis & 'aspas'");
    mkdirSync(odd, { recursive: true });
    for (const name of ['-começa com hífen.mp4', "it's 100% ção [1];,=@#$.mp4", 'emoji 🎬 %03d.mp4']) {
      copyFileSync(source, join(odd, name));
      const { file } = await convert(join(odd, name), {});
      expect(existsSync(file)).toBe(true);
    }
    expect(partialsIn(odd)).toEqual([]);
  });

  it('respeita o tamanho final, nos dois modos', async () => {
    const noisy = join(folder, 'ruído.mp4');
    make(['-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=30:duration=4,noise=alls=60:allf=t', '-f', 'lavfi', '-i', 'sine=duration=4', '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', noisy]);
    for (const codec of ['h264', 'h265'] as const) {
      const { size, info } = await convert(noisy, { maxSize: 0.3, quality: 'high', codec });
      expect(size).toBeLessThanOrEqual(300_000);
      expect(size).toBeGreaterThan(100_000);
      expect(info.duration).toBeCloseTo(4, 0);
    }
    // When it already fits, the size does not grow to reach the limit.
    expect((await convert(source, { maxSize: 50 })).size).toBeLessThan(3_000_000);
  });

  it('volta ao processador quando a placa de vídeo falha no meio', async () => {
    const shop = workshop(folder);
    // Says it works, and then FFmpeg really fails: Windows does not have this one.
    const encoders = Object.assign(shop.encoders, { best: async () => ({ codec: 'h264' as const, card: 'nvenc' as const }) });
    const tried: string[] = [];
    const broken = Object.assign(new Ffmpeg(programs), {
      run: (args: string[], options: object) => {
        tried.push(args[args.indexOf('-c:v') + 1]!);
        return ffmpeg.run(args.map((arg) => (arg === 'h264_nvenc' ? 'h264_vaapi' : arg)), options);
      },
    });
    const job = context();
    const spec = conversion({ ...shop, encoders, ffmpeg: broken }, { path: source, info: await infoOf(source), folder: null }, settings({ hardware: true }));
    const { file } = await spec.run(job);
    expect((await infoOf(file)).video?.codec).toBe('h264');
    expect(tried).toEqual(['h264_nvenc', 'libx264']);
    expect(job.notes.at(-1)).toContain('o processador fez no lugar');
  });

  it('segue a rotação que o celular gravou', async () => {
    const turned = join(folder, 'deitado.mp4');
    try {
      make(['-display_rotation', '90', '-i', source, '-c', 'copy', turned]);
    } catch {
      // How the FFmpeg of Ubuntu 22.04 says it.
      make(['-i', source, '-c', 'copy', '-metadata:s:v', 'rotate=90', turned]);
    }
    expect((await infoOf(turned)).video).toMatchObject({ width: 360, height: 640 });
    expect((await convert(turned, { resolution: 180 })).info.video).toMatchObject({ width: 180, height: 320 });
  });

  it('traz um vídeo HDR para as cores comuns', async () => {
    const hdr = join(folder, 'hdr.mp4');
    make(['-f', 'lavfi', '-i', 'color=white:size=320x180:rate=30:duration=1', '-vf', 'format=yuv420p10le,setparams=color_primaries=bt2020:color_trc=arib-std-b67:colorspace=bt2020nc', '-c:v', 'libx265', '-preset', 'ultrafast', '-x265-params', 'log-level=error', '-color_primaries', 'bt2020', '-color_trc', 'arib-std-b67', '-colorspace', 'bt2020nc', hdr]);
    expect((await infoOf(hdr)).video?.hdr).toBe(true);
    const { file, info } = await convert(hdr, {});
    expect(info.video).toMatchObject({ hdr: false, pixelFormat: 'yuv420p' });
    expect(Math.min(...pixel(file, 0, 10, 10))).toBeGreaterThan(150);
  });

  it('recusa quando falta espaço, sem deixar nada', async () => {
    const info = await infoOf(source);
    const before = readdirSync(folder);
    const spec = conversion({ ...workshop(folder), free: async () => 1000 }, { path: source, info, folder: null }, settings());
    await expect(spec.run(context())).rejects.toThrow(/Falta espaço no disco/);
    expect(readdirSync(folder)).toEqual(before);
  });

  it('explica quando a pasta de destino não existe mais', async () => {
    await expect(convert(source, {}, join(folder, 'apagada'))).rejects.toThrow('A pasta de destino não existe mais');
  });

  it('não repete no processador o que a placa de vídeo não estragou', async () => {
    const info = await infoOf(source);
    const shop = workshop(folder);
    const encoders = Object.assign(shop.encoders, { best: async () => ({ codec: 'h264' as const, card: 'nvenc' as const }) });
    const job = context();
    await expect(conversion({ ...shop, encoders }, { path: join(folder, 'sumiu.mp4'), info, folder }, settings({ hardware: true })).run(job)).rejects.toThrow('não está mais onde estava');
    expect(job.notes).toEqual([]);
    expect(partialsIn(folder)).toEqual([]);
  });

  it('explica um arquivo que não é vídeo', async () => {
    const fake = join(folder, 'texto.mp4');
    writeFileSync(fake, 'isto não é um vídeo'.repeat(100));
    await expect(infoOf(fake)).rejects.toThrow('O arquivo está incompleto, danificado ou não é um vídeo.');
  });
});
