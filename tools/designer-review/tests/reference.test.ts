import { createWriteStream } from 'node:fs';
import { mkdir, mkdtemp, readdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { beforeEach, describe, expect, it } from 'vitest';
import { ZipFile } from 'yazl';
import { copyFolder, isKept, isSafePath, listFiles } from '../src/main/reference/files';
import { guessScale, imageSize, previewSize, readReference } from '../src/main/reference/read';
import { unpack } from '../src/main/reference/unpack';

let folder: string;
beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), 'designer-review-'));
});

const fixture = (name: string) => join(__dirname, 'fixtures', name);
const write = async (path: string, content: string | Buffer) => {
  await mkdir(dirname(join(folder, path)), { recursive: true });
  await writeFile(join(folder, path), content);
};
/** Only the header, which is all that is read. */
const png = (width: number, height: number) => {
  const data = Buffer.alloc(33);
  data.writeUInt32BE(0x89504e47, 0);
  data.writeUInt32BE(0x0d0a1a0a, 4);
  data.writeUInt32BE(width, 16);
  data.writeUInt32BE(height, 20);
  return data;
};
async function zip(entries: Record<string, string | Buffer>, change?: (data: Buffer) => Buffer): Promise<string> {
  const file = new ZipFile();
  for (const [name, content] of Object.entries(entries)) file.addBuffer(Buffer.from(content), name, { compress: name.endsWith('.css') });
  file.end();
  const path = join(folder, 'prototipo.zip');
  await pipeline(file.outputStream, createWriteStream(path));
  if (change) {
    const { readFile } = await import('node:fs/promises');
    await writeFile(path, change(await readFile(path)));
  }
  return path;
}
/** The library that makes the test files refuses bad names, so they are changed afterwards to one of the same length. */
const renamed = (from: string, to: string) => (data: Buffer) => Buffer.from(data.toString('latin1').replaceAll(from, to), 'latin1');

describe('ler o canvas', () => {
  it('lê as telas do índice, com tamanho, título e página, na ordem em que são vistas', async () => {
    const { kind, boards, notes } = await readReference(fixture('canvas'));
    expect(kind).toBe('canvas');
    expect(boards.map(({ id, title, page, width, height, scrolls }) => ({ id, title, page, width, height, scrolls }))).toEqual([
      { id: 'project/Main.dc.html', title: 'Lista de pedidos', page: 'Web', width: 1280, height: 800, scrolls: true },
      { id: 'project/Pedido.dc.html', title: 'Pedido', page: 'Web', width: 1280, height: 800, scrolls: false },
      { id: 'project/Selo.dc.html', title: 'Selo', page: 'Web', width: 120, height: 40, scrolls: false },
      { id: 'project/Celular.dc.html', title: 'Pedidos no celular', page: 'Celular', width: 390, height: 844, scrolls: false },
    ]);
    expect(notes).toEqual([]);
  });

  it('reconhece o índice pelo conteúdo, e conta o que faltou ou sobrou', async () => {
    await write('indice.json', JSON.stringify({ boards: { 'A.dc.html': { w: 400, h: 300 }, 'B.dc.html': { w: 400, h: 300 }, '../fora.dc.html': { w: 400, h: 300 }, 'C.dc.html': { w: 'largo' } } }));
    await write('package.json', '{"name":"outra coisa"}');
    await write('A.dc.html', '<title>Início</title><x-dc></x-dc>');
    await write('C.dc.html', `<x-dc></x-dc><script data-dc-script data-props='{"$preview":{"width":500,"height":600}}'></script>`);
    await write('Solta.dc.html', '<x-dc></x-dc>');
    await write('ds/tema/Botao.dc.html', '<x-dc></x-dc>');
    const { boards, notes } = await readReference(folder);
    expect(boards.map(({ id, width }) => [id, width])).toEqual([['A.dc.html', 400], ['C.dc.html', 500], ['Solta.dc.html', 1440]]);
    expect(notes).toHaveLength(4);
    expect(notes.join('\n')).toMatch(/B\.dc\.html está no índice[\s\S]*fora\.dc\.html está no índice[\s\S]*não diz o tamanho da tela C[\s\S]*1 tela não estava no índice/);
  });

  it('sem o índice, usa o tamanho que cada tela declara', async () => {
    await write('Tela.dc.html', `<x-dc></x-dc><script data-dc-script data-props="{&quot;$preview&quot;:{&quot;width&quot;:390,&quot;height&quot;:844}}"></script>`);
    const { kind, boards, notes } = await readReference(folder);
    expect(kind).toBe('canvas');
    expect(boards[0]).toMatchObject({ width: 390, height: 844, scrolls: false });
    expect(notes[0]).toContain('não veio junto');
    expect(previewSize('<p>nada</p>')).toBeNull();
  });
});

describe('ler as outras formas', () => {
  it('páginas prontas em HTML', async () => {
    const { kind, boards } = await readReference(fixture('html'));
    expect({ kind, titles: boards.map(({ title }) => title) }).toEqual({ kind: 'html', titles: ['Convite'] });
  });

  it('imagens, com as exportadas no dobro do tamanho', async () => {
    await write('Lista.png', png(2560, 1600));
    await write('Celular.png', png(390, 844));
    await write('Quebrada.png', 'não é');
    const { kind, boards, notes } = await readReference(folder);
    expect(kind).toBe('images');
    expect(boards.map(({ title, width, height, scale }) => ({ title, width, height, scale }))).toEqual([
      { title: 'Celular', width: 390, height: 844, scale: 1 },
      { title: 'Lista', width: 1280, height: 800, scale: 2 },
    ]);
    expect(notes.join(' ')).toMatch(/Quebrada\.png não é uma imagem.*mude a escala/);
  });

  it('diz o que achou quando não entende nada', async () => {
    await write('dados.json', '{}');
    await expect(readReference(folder)).rejects.toThrow(/Não encontrei telas aqui.*dados\.json/);
  });

  it('tamanho e escala das imagens', () => {
    const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xc0, 0, 11, 8, 0x01, 0x2c, 0x01, 0x90, 1, 1, 0x11, 0]);
    expect(imageSize(jpeg)).toEqual({ width: 400, height: 300 });
    const webp = Buffer.alloc(32);
    webp.write('RIFF', 0, 'latin1');
    webp.write('WEBPVP8X', 8, 'latin1');
    webp.writeUIntLE(779, 24, 3);
    webp.writeUIntLE(1687, 27, 3);
    expect(imageSize(webp)).toEqual({ width: 780, height: 1688 });
    expect(imageSize(Buffer.from('nada'))).toBeNull();
    expect([780, 1280, 2880, 1170, 999].map(guessScale)).toEqual([2, 1, 2, 3, 1]);
  });
});

describe('ZIP', () => {
  it('extrai só o que faz parte de uma página', async () => {
    const file = await zip({ 'project/A.dc.html': '<x-dc></x-dc>', 'estilo.css': 'a{}', '_blob/abc123': 'imagem', 'instalar.exe': 'MZ', 'notas.docx': 'x' });
    expect(await unpack(file, join(folder, 'fora'))).toBe(2);
    expect(await listFiles(join(folder, 'fora'))).toEqual(['_blob/abc123', 'estilo.css', 'project/A.dc.html']);
  });

  it.each([
    ['../fuga.html', 'xx/fuga.html'],
    ['C:/fuga.html', 'xx/fuga.html'],
    ['a:fuga1.html', 'a_fuga1.html'],
    ['..\\fuga.html', 'xx/fuga.html'],
  ])('recusa um caminho para fora: %s', async (bad, good) => {
    const file = await zip({ [good]: '<p>oi</p>' }, renamed(good, bad));
    await expect(unpack(file, join(folder, 'dentro'))).rejects.toThrow('fora do lugar');
    expect((await readdir(folder)).filter((name) => name.includes('fuga'))).toEqual([]);
  });

  it('recusa o que é grande demais, o que mente sobre o tamanho e o que não é ZIP', async () => {
    const big = await zip({ 'a.css': 'a'.repeat(50_000) });
    await expect(unpack(big, join(folder, 'a'), { bytes: 10_000, files: 10 })).rejects.toThrow('grande demais');
    const many = await zip({ 'a.css': '', 'b.css': '', 'c.css': '' });
    await expect(unpack(many, join(folder, 'b'), { bytes: 10_000, files: 2 })).rejects.toThrow('grande demais');
    const size = Buffer.alloc(4);
    size.writeUInt32LE(50_000);
    const liar = await zip({ 'a.css': 'a'.repeat(50_000) }, (data) => Buffer.from(data.toString('latin1').replaceAll(size.toString('latin1'), '\x10\0\0\0'), 'latin1'));
    await expect(unpack(liar, join(folder, 'c'))).rejects.toThrow('danificado');
    await write('texto.zip', 'isto não é um zip');
    await expect(unpack(join(folder, 'texto.zip'), join(folder, 'd'))).rejects.toThrow('não é um ZIP');
  });

  it('nomes que o Windows entende de outro jeito', () => {
    expect(['a/b.png', 'Tela 1.html', 'ação.css'].every(isSafePath)).toBe(true);
    expect(['nul.png', 'a/CON', 'a//b', 'a/../b', 'fim.', 'a:b', 'x\u0000.png'].some(isSafePath)).toBe(false);
    expect([isKept('a.EXE'), isKept('a.PNG'), isKept('sem-extensao')]).toEqual([false, true, false]);
  });
});

it('copia uma pasta sem levar o que não é do protótipo', async () => {
  await write('de/index.html', 'a');
  await write('de/node_modules/x/index.js', 'a');
  await write('de/.git/config.json', '{}');
  await write('de/chave.pem', 'segredo');
  await copyFolder(join(folder, 'de'), join(folder, 'para'));
  expect(await listFiles(join(folder, 'para'))).toEqual(['index.html']);
});
