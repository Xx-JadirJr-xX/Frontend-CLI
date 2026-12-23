import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { inflateSync } from 'node:zlib';
import { afterAll, describe, expect, it } from 'vitest';
import { encodeIco } from '@tool/main/draw/ico';
import { encodePng, type Pixels } from '@tool/main/draw/png';
import type { Draw } from '@tool/main/draw/window';
import { fileName, newFolder, pngOf, writeIcons } from '@tool/main/export';
import { ADAPTIVE_SAFE, iconFiles, MASKABLE_SAFE, WINDOWS_SIZES, type IconOptions } from '@tool/shared/icon-sets';
import { readSvg } from '@tool/shared/svg/read';

const folder = mkdtempSync(join(tmpdir(), 'svg-icons-'));
afterAll(() => rmSync(folder, { recursive: true, force: true }));

/** Red on the left and half-transparent blue on the right, with a transparent first line. */
function picture(size: number): Pixels {
  const data = Buffer.alloc(size * size * 4);
  for (let y = 1; y < size; y += 1) for (let x = 0; x < size; x += 1) data.set(x < size / 2 ? [255, 0, 0, 255] : [0, 0, 255, 128], (y * size + x) * 4);
  return { width: size, height: size, data };
}

/** Reads a PNG back, by the rules of the format and not by the code that wrote it. */
function decode(png: Buffer): Pixels & { channels: number } {
  const [width, height, channels] = [png.readUInt32BE(16), png.readUInt32BE(20), png[25] === 2 ? 3 : 4];
  const parts: Buffer[] = [];
  for (let at = 8; at < png.length; at += png.readUInt32BE(at) + 12) if (png.toString('latin1', at + 4, at + 8) === 'IDAT') parts.push(png.subarray(at + 8, at + 8 + png.readUInt32BE(at)));
  const lines = inflateSync(Buffer.concat(parts));
  const stride = width * channels;
  const data = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y += 1) {
    const filter = lines[y * (stride + 1)]!;
    for (let i = 0; i < stride; i += 1) {
      const a = i >= channels ? data[y * stride + i - channels]! : 0;
      const b = y ? data[(y - 1) * stride + i]! : 0;
      const c = y && i >= channels ? data[(y - 1) * stride + i - channels]! : 0;
      const p = a + b - c;
      const [pa, pb, pc] = [Math.abs(p - a), Math.abs(p - b), Math.abs(p - c)];
      const guess = [0, a, b, (a + b) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? b : c][filter]!;
      data[y * stride + i] = lines[y * (stride + 1) + 1 + i]! + guess;
    }
  }
  return { width, height, channels, data };
}

describe('PNG', () => {
  it('guarda os pixels sem perder nada', () => {
    const noise = Buffer.from(Array.from({ length: 31 * 17 * 4 }, (_, i) => (i * 7919 + (i >> 3) * 31) & 255));
    for (const image of [picture(20), { width: 31, height: 17, data: noise }]) expect(decode(encodePng(image))).toEqual({ ...image, channels: 4 });
  });

  it('sai sem o canal de transparência quando é pedido', () => {
    const { channels, data } = decode(encodePng(picture(8), { opaque: true }));
    expect(channels).toBe(3);
    expect([...data.subarray(24, 27)]).toEqual([255, 0, 0]);
  });
});

describe('ICO', () => {
  const file = join(folder, 'icone.ico');
  writeFileSync(file, encodeIco(WINDOWS_SIZES.map(picture)));

  it('aponta para cada imagem, com 256 em PNG', () => {
    const ico = readFileSync(file);
    expect(ico.readUInt16LE(4)).toBe(7);
    const entries = WINDOWS_SIZES.map((_, index) => ({ side: ico[6 + index * 16]! || 256, length: ico.readUInt32LE(14 + index * 16), offset: ico.readUInt32LE(18 + index * 16) }));
    expect(entries.map(({ side }) => side)).toEqual(WINDOWS_SIZES);
    expect(entries.at(-1)!.offset + entries.at(-1)!.length).toBe(ico.length);
    expect(ico.subarray(entries.at(-1)!.offset).toString('latin1', 1, 4)).toBe('PNG');
  });

  it.runIf(process.platform === 'win32')('abre no Windows com todos os tamanhos e as cores certas', () => {
    // The decoder of Windows itself, and the older one, which programs use to pick a size.
    const script = `
      Add-Type -AssemblyName PresentationCore, WindowsBase, System.Drawing
      $stream = [IO.File]::OpenRead($env:ICON)
      $decoder = New-Object Windows.Media.Imaging.IconBitmapDecoder $stream, 'PreservePixelFormat', 'OnLoad'
      $stream.Close()
      foreach ($frame in $decoder.Frames) {
        $image = New-Object Windows.Media.Imaging.FormatConvertedBitmap $frame, ([Windows.Media.PixelFormats]::Bgra32), $null, 0
        $n = $image.PixelWidth
        $pixels = New-Object byte[] ($n * $n * 4)
        $image.CopyPixels($pixels, $n * 4, 0)
        $right = (($n / 2) * $n + $n - 1) * 4
        $left = (($n / 2) * $n) * 4
        "frame $n $($image.PixelHeight) $($pixels[$left..($left + 3)] -join ',') $($pixels[$right..($right + 3)] -join ',') $($pixels[3])"
      }
      foreach ($n in 16, 24, 32, 48, 64, 128) {
        $icon = New-Object Drawing.Icon $env:ICON, $n, $n
        $bitmap = $icon.ToBitmap()
        "icon $($icon.Width) $($bitmap.GetPixel(0, $n / 2).Name) $($bitmap.GetPixel(0, 0).A)"
      }`;
    const output = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { env: { ...process.env, ICON: file } }).toString().trim().split(/\r?\n/);
    expect(output.slice(0, 7).sort()).toEqual(WINDOWS_SIZES.map((n) => `frame ${n} ${n} 0,0,255,255 255,0,0,128 0`).sort());
    expect(output.slice(7)).toEqual([16, 24, 32, 48, 64, 128].map((n) => `icon ${n} ffff0000 0`));
  });
});

const options: IconOptions = { name: 'Meu app', background: '#123456', transparent: true, scale: 1, ink: '#ffffff' };
const { root } = readSvg('<svg viewBox="0 0 24 24"><path d="M0 0h24v24z"/></svg>');

describe('conjuntos', () => {
  const sizes = (set: Parameters<typeof iconFiles>[0], change: Partial<IconOptions> = {}) =>
    Object.fromEntries(iconFiles(set, { ...options, ...change }).map((file) => [file.path, file.kind === 'png' ? file.size : file.kind === 'ico' ? file.sizes : file.kind]));

  it('têm os arquivos e tamanhos que cada sistema pede', () => {
    expect(sizes('windows')).toEqual({ 'icon.ico': [16, 24, 32, 48, 64, 128, 256] });
    expect(sizes('web')).toEqual({
      'favicon.ico': [16, 32, 48], 'icon.svg': 'svg', 'apple-touch-icon.png': 180, 'icon-192.png': 192, 'icon-512.png': 512, 'icon-maskable-512.png': 512,
      'site.webmanifest': 'text', 'head.html': 'text', 'LEIA-ME.txt': 'text',
    });
    expect(sizes('ios')).toEqual({ 'AppIcon.appiconset/AppIcon-1024.png': 1024, 'AppIcon.appiconset/Contents.json': 'text', 'LEIA-ME.txt': 'text' });
    const android = sizes('android');
    for (const [density, launcher, layer] of [['mdpi', 48, 108], ['hdpi', 72, 162], ['xhdpi', 96, 216], ['xxhdpi', 144, 324], ['xxxhdpi', 192, 432]] as const) {
      expect(android).toMatchObject({ [`res/mipmap-${density}/ic_launcher.png`]: launcher, [`res/mipmap-${density}/ic_launcher_round.png`]: launcher, [`res/mipmap-${density}/ic_launcher_foreground.png`]: layer });
    }
    expect(android).toMatchObject({ 'play-store-512.png': 512, 'res/mipmap-anydpi-v26/ic_launcher.xml': 'text', 'res/values/ic_launcher_background.xml': 'text' });
  });

  it('só têm transparência onde o sistema aceita, e cabem no que ele não corta', () => {
    const files = (['web', 'android', 'ios'] as const).flatMap((set) => iconFiles(set, options));
    const picture = (path: string) => files.find((file) => file.path.endsWith(path)) as Extract<(typeof files)[number], { kind: 'png' }>;
    for (const path of ['apple-touch-icon.png', 'icon-maskable-512.png', 'AppIcon-1024.png']) expect(picture(path)).toMatchObject({ opaque: true, look: { background: '#123456', corner: 0 } });
    // Google Play asks for 32 bits, with nothing transparent.
    expect(picture('play-store-512.png')).toMatchObject({ look: { background: '#123456', corner: 0 } });
    expect(picture('play-store-512.png').opaque).toBeUndefined();
    expect(picture('icon-192.png').look.background).toBeNull();
    expect(picture('mdpi/ic_launcher_foreground.png').look.background).toBeNull();
    // The corners of the drawing are inside the circle that is never cut.
    expect(MASKABLE_SAFE * Math.SQRT2).toBeLessThanOrEqual(0.8 + 1e-9);
    expect(ADAPTIVE_SAFE * Math.SQRT2 * 108).toBeLessThanOrEqual(66 + 1e-9);
    expect(iconFiles('windows', { ...options, scale: 2 })[0]).toMatchObject({ look: { scale: 1 } });
  });

  it('o manifest aponta para arquivos que existem, com o tamanho certo', () => {
    const files = iconFiles('web', options);
    const text = (path: string) => (files.find((file) => file.path === path) as { text: string }).text;
    const { icons } = JSON.parse(text('site.webmanifest')) as { icons: { src: string; sizes: string }[] };
    for (const { src, sizes: size } of icons) expect(files).toContainEqual(expect.objectContaining({ path: src.slice(1), size: Number(size.split('x')[0]) }));
    for (const [, path] of text('head.html').matchAll(/href="\/([^"]+)"/g)) expect(files.map((file) => file.path)).toContain(path);
  });
});

describe('gravar', () => {
  const draw: Draw = async (_, width, height) => ({ width, height, data: Buffer.alloc(width * height * 4, 255) });

  it('cria uma pasta nova a cada vez e nunca mexe na que já existe', async () => {
    const first = await writeIcons(folder, 'Meu: app', root, ['windows', 'ios'], options, draw);
    const second = await writeIcons(folder, 'Meu: app', root, ['windows'], options, draw);
    expect([first, second]).toEqual([join(folder, 'Meu app - ícones'), join(folder, 'Meu app - ícones (2)')]);
    expect(readdirSync(first, { recursive: true, encoding: 'utf8' }).map((path) => path.replaceAll('\\', '/')).sort()).toEqual([
      'Windows', 'Windows/icon.ico', 'iOS', 'iOS/AppIcon.appiconset', 'iOS/AppIcon.appiconset/AppIcon-1024.png', 'iOS/AppIcon.appiconset/Contents.json', 'iOS/LEIA-ME.txt',
    ]);
    expect(readdirSync(second)).toEqual(['icon.ico']);
    expect(decode(readFileSync(join(first, 'iOS/AppIcon.appiconset/AppIcon-1024.png')))).toMatchObject({ width: 1024, height: 1024, channels: 3 });
  });

  it('não deixa nada pela metade quando um desenho falha', async () => {
    const broken: Draw = async (svg, width, height) => (width === 1024 ? Promise.reject(new Error('pesado')) : draw(svg, width, height));
    await expect(writeIcons(folder, 'falha', root, ['windows', 'ios'], options, broken)).rejects.toThrow('pesado');
    expect(existsSync(join(folder, 'falha - ícones'))).toBe(false);
  });

  it('PNG na proporção do desenho', async () => {
    const wide = readSvg('<svg viewBox="0 0 200 50"/>').root;
    expect(decode(await pngOf(wide, { width: 100, background: null, ink: '#000000' }, draw))).toMatchObject({ width: 100, height: 25, channels: 4 });
    const tall = readSvg('<svg viewBox="0 0 10 1000"/>').root;
    await expect(pngOf(tall, { width: 100, background: null, ink: '#000000' }, draw)).rejects.toThrow('4096');
  });

  it('dá nomes que o Windows aceita', async () => {
    expect(['a/b\\c:d', 'nul', ' ponto. ', '', '../../x', 'com1.txt'].map(fileName)).toEqual(['a b c d', 'desenho nul', 'ponto', 'desenho', '.. .. x', 'desenho com1.txt']);
    expect(await newFolder(folder, 'x')).toBe(join(folder, 'x'));
  });
});
