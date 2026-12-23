import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Attachments, withFiles } from '@platform/main/attachments';
import { messageContent } from '@platform/main/providers/claude';

const png = (size = 20) => Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(size)]);

describe('anexos', () => {
  let dir: string;
  beforeEach(() => (dir = mkdtempSync(join(tmpdir(), 'ia-desktop-att-'))));
  afterEach(() => rmSync(dir, { recursive: true, force: true }));
  const attachments = (shrink?: (data: Buffer) => Buffer | null) => new Attachments(join(dir, 'guardados'), shrink);

  it('guarda uma cópia da imagem, reconhecida pelo conteúdo', async () => {
    const store = attachments();
    const added = await store.addImage('print.jpg', png());
    expect(added).toMatchObject({ kind: 'image', name: 'print.jpg' });
    expect(added.path.endsWith('.png')).toBe(true);
    expect(await store.preview(added.id)).toMatch(/^data:image\/png;base64,/);
    await expect(store.addImage('falsa.png', Buffer.from('<svg/>'))).rejects.toThrow('não é uma imagem');
  });

  it('reduz as grandes e recusa as que continuam grandes', async () => {
    const large = png(6_000_000);
    expect(readFileSync((await attachments(() => png()).addImage('a.png', large)).path).length).toBeLessThan(100);
    await expect(attachments().addImage('a.png', large)).rejects.toThrow('grande demais');
  });

  it('de outros arquivos guarda só o caminho', async () => {
    const store = attachments();
    const notes = join(dir, 'notas.txt');
    writeFileSync(notes, 'x');
    // Named as an image, but not one.
    const odd = join(dir, 'estranho.png');
    writeFileSync(odd, 'texto');
    const added = [await store.addFile(notes), await store.addFile(odd), await store.addFile(dir)];
    expect(added.map(({ kind }) => kind)).toEqual(['file', 'file', 'file']);
    expect(withFiles('Leia', added.slice(0, 1))).toBe(`Leia\n\nArquivos anexados:\n- ${notes}`);
    expect(existsSync(join(dir, 'guardados'))).toBe(false);
    await expect(store.addFile(join(dir, 'nada.txt'))).rejects.toThrow('não existe mais');
    await expect(store.addFile('relativo.txt')).rejects.toThrow('inválido');
  });

  it('só entrega o que o usuário adicionou', () => {
    expect(() => attachments().get(['outro'])).toThrow('não está mais disponível');
  });

  it('apaga só as imagens antigas', async () => {
    mkdirSync(join(dir, 'guardados'));
    writeFileSync(join(dir, 'guardados', 'a.png'), png());
    const store = attachments();
    await store.removeOld();
    expect(readdirSync(join(dir, 'guardados'))).toEqual(['a.png']);
    await store.removeOld(Date.now() + 31 * 24 * 60 * 60 * 1000);
    expect(readdirSync(join(dir, 'guardados'))).toEqual([]);
  });

  it('monta a mensagem do Claude com a imagem antes do texto', async () => {
    const image = await attachments().addImage('a.png', png());
    expect(await messageContent('oi', [])).toBe('oi');
    expect(await messageContent('Veja', [image])).toMatchObject([{ type: 'image', source: { media_type: 'image/png' } }, { type: 'text', text: 'Veja' }]);
    expect(await messageContent('', [image])).toHaveLength(1);
  });
});
