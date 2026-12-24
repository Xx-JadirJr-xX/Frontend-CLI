import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { DEFAULT_OPTIONS, OUTPUT_FORMATS, forFormat } from '@tool/shared/convert';
import { convert, decode, describe as describePicture, encodePixels, preview } from '@tool/main/engine/codec';
import { readDetails } from '@tool/main/engine/details';
import { detectFormat } from '@tool/main/engine/detect';
import { friendlyError } from '@tool/main/engine/errors';
import { bmp, CORNERS, corners, cornersRgba, DETAILS, dib, ico, noisy, readCorners } from './samples';

const png = { ...DEFAULT_OPTIONS, ...forFormat('png') };
const near = (actual: Record<string, number[]>, tolerance = 12) => {
  for (const [name, colour] of Object.entries(CORNERS)) actual[name]!.forEach((value, index) => expect(Math.abs(value - colour[index]!), `${name} ${actual[name]}`).toBeLessThanOrEqual(tolerance));
};
const svg = (extra = '') => Buffer.from(`<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg" width="40" height="20"><rect width="20" height="10" fill="#f00"/><rect x="20" width="20" height="10" fill="#0f0"/><rect y="10" width="20" height="10" fill="#00f"/><rect x="20" y="10" width="20" height="10" fill="#ff0"/>${extra}</svg>`);

describe('ler', () => {
  const inputs: Record<string, () => Promise<Buffer> | Buffer> = {
    png: () => corners().png().toBuffer(),
    jpeg: () => corners().jpeg({ quality: 100, chromaSubsampling: '4:4:4' }).toBuffer(),
    webp: () => corners().webp({ lossless: true }).toBuffer(),
    gif: () => corners().gif().toBuffer(),
    avif: () => corners().avif({ quality: 100, chromaSubsampling: '4:4:4' }).toBuffer(),
    tiff: () => corners().tiff({ compression: 'lzw' }).toBuffer(),
    svg: () => svg(),
    bmp: () => bmp(40, 20, { bits: 24 }),
    ico: async () => ico({ size: 40, bits: 32, content: await corners(40, 40).png().toBuffer() }),
  };
  it.each(Object.keys(inputs))('abre %s pelo conteúdo, com os cantos no lugar', async (format) => {
    const data = await inputs[format]!();
    expect(detectFormat(data)).toBe(format);
    near(readCorners(await decode(data)));
    near(readCorners(await decode((await convert(data, png)).data)));
  });

  it.each([1, 4, 8, 16, 24, 32] as const)('BMP de %i bits', async (bits) => {
    const picture = await decode(bmp(33, 20, { bits }));
    if (bits === 1) expect(readCorners(picture)).toMatchObject({ topLeft: CORNERS.topLeft, topRight: CORNERS.topRight });
    else near(readCorners(picture));
    expect(picture.data[3]).toBe(255);
  });

  it('BMP de cima para baixo, comprimido e com transparência', async () => {
    near(readCorners(await decode(bmp(40, 20, { bits: 24, topDown: true }))));
    near(readCorners(await decode(bmp(40, 20, { bits: 8, rle: true }))));
    const clear = await decode(bmp(40, 20, { bits: 32, masks: [0xff0000, 0xff00, 0xff, 0xff000000] }));
    near(readCorners(clear));
    expect(clear.data[3]).toBe(128);
  });

  it('ícone: usa a maior imagem, com a máscara', async () => {
    const icon = ico({ size: 16, bits: 32, content: await corners(16, 16).png().toBuffer() }, { size: 32, bits: 24, content: dib(32, 32, { bits: 24, mask: (x) => x === 0 }) });
    const picture = await decode(icon);
    expect(picture.width).toBe(32);
    expect(picture.data[3]).toBe(0);
    expect(picture.data[7]).toBe(255);
    near(readCorners(picture));
  });

  it('a foto deitada sai em pé, e a rotação não fica no arquivo', async () => {
    // Orientation 6: the camera was turned, and the top of the scene is on the right of the file.
    const stored = await sharp(cornersRgba(40, 20), { raw: { width: 40, height: 20, channels: 4 } }).rotate(-90).toBuffer({ resolveWithObject: true });
    const photo = await sharp(stored.data, { raw: { width: 20, height: 40, channels: 4 } }).withMetadata({ orientation: 6 }).jpeg({ quality: 100, chromaSubsampling: '4:4:4' }).toBuffer();
    expect(await describePicture(photo, 96)).toMatchObject({ width: 40, height: 20 });
    near(readCorners(await decode(photo)));
    const { data, width } = await convert(photo, { ...png, keepDetails: true });
    expect(width).toBe(40);
    near(readCorners(await decode(data)));
    expect((await sharp(data).metadata()).orientation ?? 1).toBe(1);
  });

  it('o perfil de cor é aplicado, e não descartado', async () => {
    const wide = await sharp({ create: { width: 8, height: 8, channels: 3, background: '#40c040' } }).withIccProfile('p3').png().toBuffer();
    const [r, g, b] = (await decode(wide)).data;
    expect([r, g, b]).toEqual([64, 192, 64].map((value) => expect.closeTo(value, -0.7)));
    const stored = await sharp(wide, { ignoreIcc: true }).raw().toBuffer();
    expect([...stored.subarray(0, 3)]).not.toEqual([64, 192, 64]);
    expect((await sharp((await convert(wide, png)).data).metadata()).icc).toBeUndefined();
  });

  it('o texto de um SVG aparece, ou a ferramenta diz por que não', async () => {
    const written = svg('<text x="2" y="16" font-size="16" font-family="sans-serif">Oi</text>');
    if (process.platform === 'linux') {
      await expect(decode(written)).rejects.toThrow('tem textos');
      await expect(decode(svg('<!-- <text> -->'))).resolves.toBeDefined();
      return;
    }
    expect((await decode(written)).data.equals((await decode(svg())).data)).toBe(false);
  });

  it('um SVG não traz arquivos do computador e cresce sem perder nitidez', async () => {
    const outside = await decode(svg('<image href="file:///C:/Windows/System32/@facial-recognition-windows-hello.gif" width="40" height="20"/>'));
    near(readCorners(outside));
    expect(await convert(svg(), { ...png, maxWidth: 400 })).toMatchObject({ width: 400, height: 200 });
    const { data } = await decode((await convert(svg(), { ...png, maxWidth: 400 })).data);
    // The border between two colours is still a line, and not a gradient.
    expect([...data.subarray(195 * 4, 195 * 4 + 3)]).toEqual([255, 0, 0]);
    expect([...data.subarray(205 * 4, 205 * 4 + 3)]).toEqual([0, 255, 0]);
  });

  it.each([
    ['vazio', Buffer.alloc(0), 'vazio'],
    ['texto', Buffer.from('uma lista de compras'), 'não é uma imagem'],
    ['HEIC', Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypheic\0\0\0\0mif1heic')]), 'HEIC'],
    ['BMP cortado', bmp(40, 20, { bits: 24 }).subarray(0, 300), 'corrompido'],
    ['BMP com o começo errado', Buffer.from('BM' + '\0'.repeat(80)), 'corrompido'],
    ['ícone cortado', Buffer.from([0, 0, 1, 0, 3, 0, 9]), 'corrompido'],
  ])('%s diz o que houve', async (_, data, reason) => {
    expect(friendlyError(await decode(data).catch((error: unknown) => error))).toContain(reason);
  });

  it('arquivos cortados no meio são recusados', async () => {
    for (const format of ['png', 'jpeg', 'webp', 'avif', 'tiff'] as const) {
      const data = await noisy(200, 200)[format]().toBuffer();
      await expect(convert(data.subarray(0, data.length / 2), DEFAULT_OPTIONS), format).rejects.toThrow();
    }
  });

  it('pontos demais são recusados antes de ocupar a memória', async () => {
    const huge = await sharp({ create: { width: 20_000, height: 15_000, channels: 3, background: '#fff' }, limitInputPixels: false }).png().toBuffer();
    expect(friendlyError(await convert(huge, DEFAULT_OPTIONS).catch((error: unknown) => error))).toMatch(/megapixels|pixels demais/);
  });
});

describe('gravar', () => {
  it.each(OUTPUT_FORMATS)('%s, reduzido e nunca aumentado', async (format) => {
    const data = await noisy(300, 150).png().toBuffer();
    const options = { ...DEFAULT_OPTIONS, ...forFormat(format) };
    const small = await convert(data, { ...options, maxWidth: 100, maxHeight: 100 });
    expect([small.width, small.height, detectFormat(small.data)]).toEqual([100, 50, format]);
    expect(await convert(data, { ...options, maxWidth: 4000 })).toMatchObject({ width: 300, height: 150 });
  });

  it('a qualidade muda o tamanho, e PNG e WebP sem perda guardam cada ponto', async () => {
    const data = await noisy(300, 150).png().toBuffer();
    for (const format of OUTPUT_FORMATS) {
      const sizes = await Promise.all([20, 95].map(async (quality) => (await convert(data, { ...DEFAULT_OPTIONS, format, quality, lossless: false })).data.length));
      expect(sizes[0], format).toBeLessThan(sizes[1]!);
    }
    const original = (await decode(data)).data;
    for (const format of ['png', 'webp'] as const) {
      const copy = await decode((await convert(data, { ...DEFAULT_OPTIONS, format, quality: 1, lossless: true })).data);
      expect(copy.data.equals(original), format).toBe(true);
    }
  });

  it('a transparência continua, e em JPEG vira a cor escolhida', async () => {
    const clear = await sharp({ create: { width: 10, height: 10, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).png().toBuffer();
    expect((await decode((await convert(clear, DEFAULT_OPTIONS)).data)).data[3]).toBe(0);
    const { data } = await decode((await convert(clear, { ...DEFAULT_OPTIONS, ...forFormat('jpeg'), background: '#ff8000' })).data);
    expect([...data.subarray(0, 3)]).toEqual([255, 128, 0].map((value) => expect.closeTo(value, -0.5)));
  });

  it('a animação continua em WebP, e nos outros vai o primeiro quadro', async () => {
    const frames = Buffer.concat([cornersRgba(20, 20), Buffer.alloc(20 * 20 * 4, 255), Buffer.alloc(20 * 20 * 4, 128)]);
    const gif = await sharp(frames, { raw: { width: 20, height: 60, channels: 4, pageHeight: 20 } }).gif({ delay: [100, 100, 100] }).toBuffer();
    expect((await describePicture(gif, 96)).frames).toBe(3);
    const moving = await convert(gif, { ...DEFAULT_OPTIONS, maxWidth: 10 });
    expect([moving.width, moving.height, (await sharp(moving.data).metadata()).pages]).toEqual([10, 10, 3]);
    const still = await convert(gif, png);
    expect([still.width, still.height]).toEqual([20, 20]);
    near(readCorners(await decode(still.data)));
  });

  it('de um TIFF com páginas, só a primeira', async () => {
    const pages = Buffer.concat([cornersRgba(20, 20), Buffer.alloc(20 * 20 * 4, 255)]);
    const tiff = await sharp(pages, { raw: { width: 20, height: 40, channels: 4, pageHeight: 20 } }).tiff({ compression: 'lzw' }).toBuffer();
    expect((await describePicture(tiff, 96)).frames).toBe(2);
    const { data, width, height } = await convert(tiff, { ...DEFAULT_OPTIONS, lossless: true });
    expect([width, height, (await sharp(data).metadata()).pages ?? 1]).toEqual([20, 20, 1]);
    near(readCorners(await decode(data)));
  });

  it('um lado longo demais para o formato é explicado', async () => {
    const long = await sharp({ create: { width: 17_000, height: 4, channels: 3, background: '#fff' } }).png().toBuffer();
    expect(friendlyError(await convert(long, DEFAULT_OPTIONS).catch((error: unknown) => error))).toContain('16383');
  });

  it('a prévia tem o arquivo de verdade e a original no mesmo tamanho', async () => {
    const data = await noisy(300, 150).png().toBuffer();
    const options = { ...DEFAULT_OPTIONS, maxWidth: 120 };
    const { original, result } = await preview(data, options);
    expect(result.data.equals((await convert(data, options)).data)).toBe(true);
    expect(await sharp(original).metadata()).toMatchObject({ width: 120, height: 60 });
  });
});

describe('dados da foto', () => {
  const photo = () => noisy(200, 100).withExif(DETAILS).withXmp('<x:xmpmeta xmlns:x="adobe:ns:meta/"><segredo>XMPSECRETO</segredo></x:xmpmeta>').jpeg().toBuffer();

  it.each(OUTPUT_FORMATS)('%s: somem quando pedido, e continuam quando não', async (format) => {
    const data = await photo();
    expect(await describePicture(data, 96)).toMatchObject({ hasDetails: true, hasPlace: true });
    const options = { ...DEFAULT_OPTIONS, ...forFormat(format) };
    const clean = (await convert(data, options)).data;
    const metadata = await sharp(clean).metadata();
    expect([metadata.exif, metadata.xmp, metadata.iptc]).toEqual([undefined, undefined, undefined]);
    for (const trace of ['Marca Teste', 'Autoria Teste', '2026:01:02', 'XMPSECRETO', 'Exif']) expect(clean.includes(trace), trace).toBe(false);

    const kept = (await convert(data, { ...options, keepDetails: true })).data;
    expect(readDetails((await sharp(kept).metadata()).exif)).toMatchObject(DETAILS);
    expect(kept.includes('XMPSECRETO')).toBe(false);
  });

  it('a miniatura de dentro da foto nunca vai junto', async () => {
    const picture = await sharp({ create: { width: 16, height: 16, channels: 3, background: '#123456' } }).jpeg().toBuffer();
    // A comment that no other JPEG has, right after its beginning.
    const secret = Buffer.concat([picture.subarray(0, 2), Buffer.from([0xff, 0xfe, 0, 18]), Buffer.from('MINIATURASECRETA'), picture.subarray(2)]);
    const exif = (await sharp(await photo()).metadata()).exif!;
    const tiff = Buffer.from(exif.subarray(6));
    // A second group after the first one is where cameras put it.
    const first = tiff.readUInt32LE(4);
    const next = first + 2 + tiff.readUInt16LE(first) * 12;
    tiff.writeUInt32LE(tiff.length, next);
    const entry = (tag: number, value: number) => Buffer.from([tag & 255, tag >> 8, 4, 0, 1, 0, 0, 0, ...[0, 8, 16, 24].map((bits) => (value >> bits) & 255)]);
    const group = Buffer.concat([Buffer.from([2, 0]), entry(0x0201, tiff.length + 30), entry(0x0202, secret.length), Buffer.alloc(4), secret]);
    const block = Buffer.concat([Buffer.from('Exif\0\0'), tiff, group]);
    const jpeg = await noisy(200, 100).jpeg().toBuffer();
    const withThumbnail = Buffer.concat([jpeg.subarray(0, 2), Buffer.from([0xff, 0xe1, (block.length + 2) >> 8, (block.length + 2) & 255]), block, jpeg.subarray(2)]);
    expect(withThumbnail.includes('MINIATURASECRETA')).toBe(true);
    expect(readDetails((await sharp(withThumbnail).metadata()).exif)).toMatchObject(DETAILS);
    for (const format of OUTPUT_FORMATS) {
      const { data } = await convert(withThumbnail, { ...DEFAULT_OPTIONS, ...forFormat(format), keepDetails: true });
      expect(data.includes('MINIATURASECRETA'), format).toBe(false);
      expect((await sharp(data).metadata()).exif!.length).toBeLessThan(1500);
    }
  });

  it('nomes com acento ficam legíveis, e um bloco estragado não impede a conversão', async () => {
    // The standard only has letters without accents, and the writer follows it.
    const plain = await noisy(20, 20).withExif({ IFD0: { Artist: 'JXXo da Silva' } }).jpeg().toBuffer();
    const accents = Buffer.from(plain.toString('latin1').replace('JXXo', Buffer.from('Jão').toString('latin1')), 'latin1');
    expect(readDetails((await sharp(accents).metadata()).exif).IFD0?.Artist).toBe('Jão da Silva');
    const kept = await convert(accents, { ...DEFAULT_OPTIONS, keepDetails: true });
    expect(readDetails((await sharp(kept.data).metadata()).exif).IFD0?.Artist).toBe('Jao da Silva');
    expect(readDetails(Buffer.from('II*\0\xff\xff\xff\x7f', 'latin1'))).toEqual({});
    expect(readDetails(Buffer.from('nada'))).toEqual({});
  });

  it('o editor grava os pontos que recebeu, com os dados só quando pedido', async () => {
    const original = await photo();
    const pixels = { width: 40, height: 20, data: cornersRgba(40, 20) };
    const { data } = await encodePixels(pixels, { ...png, keepDetails: true }, original);
    expect((await decode(data)).data.equals(pixels.data)).toBe(true);
    expect(readDetails((await sharp(data).metadata()).exif)).toMatchObject(DETAILS);
    expect((await sharp((await encodePixels(pixels, png, original)).data).metadata()).exif).toBeUndefined();
  });
});
