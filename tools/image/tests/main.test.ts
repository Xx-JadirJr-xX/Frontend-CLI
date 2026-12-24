import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { Batch } from '@tool/main/batch';
import { Engine, EngineStopped, type EngineProcess } from '@tool/main/engine';
import type { Reply, Request, Tasks } from '@tool/main/engine/tasks';
import { replaceFile, writeNew } from '@tool/main/files';
import { Pictures } from '@tool/main/pictures';
import { edits as validEdits, pixels as validPixels } from '@tool/main/validation';
import { Works } from '@tool/main/works';
import { DEFAULT_OPTIONS } from '@tool/shared/convert';
import { NO_ADJUST, NO_EDITS, type Edits } from '@tool/shared/edits';
import type { ImageEvent } from '@tool/shared/ipc';
import { fileName, withoutExtension } from '@tool/shared/naming';

const place = () => mkdtempSync(join(tmpdir(), 'imagem-'));
const covered: Edits = { ...NO_EDITS, marks: [{ id: 'a', type: 'hide', rect: { x: 0, y: 0, width: 5, height: 5 }, mode: 'cover', color: '#000000' }] };

/** A process that answers what it is told to, or ends. */
function fakeEngine(answer: (request: Request) => unknown | 'cai' | 'cala', patience?: number) {
  let started = 0;
  const engine = new Engine(() => {
    started += 1;
    let reply: (reply: Reply) => void = () => {};
    let exit = () => {};
    let alive = true;
    const end = () => {
      if (alive) setTimeout(() => exit());
      alive = false;
    };
    const process: EngineProcess = {
      postMessage: (request) =>
        void setTimeout(() => {
          if (!alive) return;
          const result = answer(request);
          if (result === 'cai') end();
          else if (result instanceof Error) reply({ id: request.id, error: result.message });
          else if (result !== 'cala') reply({ id: request.id, result });
        }, 5),
      onMessage: (listener) => void (reply = listener),
      onExit: (listener) => void (exit = listener),
      kill: end,
    };
    return process;
  }, patience);
  return { engine, starts: () => started };
}

describe('nomes', () => {
  const parts = { nome: 'foto', largura: 800, altura: 600, n: 3 };
  it.each([
    ['{nome}', 'foto'],
    ['', 'foto'],
    ['{nome}-{largura}x{altura}', 'foto-800x600'],
    ['{n} {outro}', '3 {outro}'],
    ['..\\..\\{nome}', '.._.._foto'],
    ['a/b:c*?"<>|', 'a_b_c______'],
    ['fim. . ', 'fim'],
    ['CON', '_CON'],
    ['com1.txt', '_com1.txt'],
    ['...', 'imagem'],
  ])('%j vira %j', (template, name) => expect(fileName(template, parts)).toBe(name));

  it('nomes longos cabem, e a extensão sai', () => {
    expect(fileName('a'.repeat(400), parts)).toHaveLength(180);
    expect(['a.b.png', '.png', 'sem'].map(withoutExtension)).toEqual(['a.b', '.png', 'sem']);
  });
});

describe('gravar', () => {
  it('nunca por cima: o novo ganha um número', async () => {
    const folder = place();
    for (const text of ['um', 'dois', 'três']) await writeNew(folder, 'a', 'png', Buffer.from(text));
    expect(readdirSync(folder).sort()).toEqual(['a (2).png', 'a (3).png', 'a.png']);
    expect(readFileSync(join(folder, 'a.png'), 'utf8')).toBe('um');
  });

  it('muitos ao mesmo tempo, com o mesmo nome, não se atropelam', async () => {
    const folder = place();
    const paths = await Promise.all(Array.from({ length: 12 }, (_, index) => writeNew(folder, 'a', 'png', Buffer.from(String(index)))));
    expect(new Set(paths).size).toBe(12);
    expect(new Set(readdirSync(folder).map((name) => readFileSync(join(folder, name), 'utf8'))).size).toBe(12);
  });

  it('substituir troca o arquivo inteiro, e uma falha não deixa restos', async () => {
    const folder = place();
    writeFileSync(join(folder, 'a.png'), 'antes');
    await replaceFile(join(folder, 'a.png'), 'depois');
    expect(readFileSync(join(folder, 'a.png'), 'utf8')).toBe('depois');
    mkdirSync(join(folder, 'pasta', 'dentro'), { recursive: true });
    await expect(replaceFile(join(folder, 'pasta'), 'x')).rejects.toThrow(process.platform === 'win32' ? 'O sistema não deixou' : 'Não foi possível gravar');
    expect(readdirSync(folder).sort()).toEqual(['a.png', 'pasta']);
    await expect(replaceFile(join(folder, 'sumiu', 'a.png'), 'x')).rejects.toThrow('não existe mais');
  });
});

describe('lista', () => {
  it.runIf(process.platform !== 'win32')('fora do Windows, nomes que só mudam em maiúsculas são de arquivos diferentes', async () => {
    const root = place();
    for (const name of ['foto.png', 'Foto.png']) writeFileSync(join(root, name), name);
    expect((await new Pictures().add([root])).pictures.map(({ name }) => name).sort()).toEqual(['Foto.png', 'foto.png']);
  });

  it('pastas trazem as imagens de dentro, sem repetir', async () => {
    const root = place();
    mkdirSync(join(root, 'viagem', 'praia'), { recursive: true });
    for (const name of ['viagem/10.png', 'viagem/9.JPG', 'viagem/notas.txt', 'viagem/praia/x.webp']) writeFileSync(join(root, name), 'x');
    const pictures = new Pictures();
    const { pictures: added } = await pictures.add([join(root, 'viagem')]);
    expect(added.map(({ name, folder }) => [folder, name])).toEqual([['viagem', '9.JPG'], ['viagem', '10.png'], [join('viagem', 'praia'), 'x.webp']]);
    const again = await pictures.add([process.platform === 'win32' ? join(root, 'viagem', '10.png').toUpperCase() : join(root, 'viagem', '10.png')]);
    expect(again).toMatchObject({ repeated: 1, pictures: [{ id: added[1]!.id }] });
    expect(JSON.stringify([added, again])).not.toContain(root.replaceAll('\\', '\\\\'));
    // A folder and one inside it, together.
    const both = await new Pictures().add([join(root, 'viagem'), join(root, 'viagem', 'praia')]);
    expect(both.pictures).toHaveLength(3);
    pictures.remove([added[0]!.id]);
    expect(() => pictures.get(added[0]!.id)).toThrow('não está mais na lista');
    await expect(pictures.add(['relativo.png'])).rejects.toThrow('inválido');
    // One that is gone does not take the others with it.
    expect(await new Pictures().add([join(root, 'viagem', '10.png'), join(root, 'sumiu.png')])).toMatchObject({ pictures: [{ name: '10.png' }], missing: ['sumiu.png'] });
  });
});

describe('motor', () => {
  it('um erro é só daquele pedido', async () => {
    const { engine, starts } = fakeEngine(({ args }) => (args[0] === 'ruim' ? new Error('O arquivo está vazio.') : 'certo'));
    const [good, bad] = await Promise.allSettled([engine.run('decode', 'boa'), engine.run('decode', 'ruim')]);
    expect(good).toMatchObject({ value: 'certo' });
    expect(bad).toMatchObject({ reason: { message: 'O arquivo está vazio.' } });
    expect(starts()).toBe(1);
  });

  it('quem demora demais é encerrado, e o próximo pedido começa outro processo', async () => {
    const { engine, starts } = fakeEngine(({ args }) => (args[0] === 'trava' ? 'cala' : 'certo'), 40);
    await expect(engine.run('decode', 'trava')).rejects.toThrow('demorou demais');
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(await engine.run('decode', 'boa')).toBe('certo');
    expect(starts()).toBe(2);
  });

  it('quando cai, os outros pedidos terminam, e só o culpado falha', async () => {
    const { engine, starts } = fakeEngine(({ args }) => (args[0] === 'bomba' ? 'cai' : args[0]));
    const names = ['a', 'b', 'bomba', 'c'];
    const first = names.map((name) => engine.run('decode', name));
    await new Promise((resolve) => setTimeout(resolve, 7));
    const results = await Promise.allSettled([...first, engine.run('decode', 'depois')]);
    expect(results.map((result) => (result.status === 'fulfilled' ? result.value : result.reason.message))).toEqual(['a', 'b', 'Esta imagem fez o leitor parar.', 'c', 'depois']);
    expect(starts()).toBeGreaterThanOrEqual(3);
  });

  it('uma queda por outro motivo não faz ninguém falhar', async () => {
    let falls = 1;
    const { engine } = fakeEngine(({ args }) => (falls-- > 0 ? 'cai' : args[0]));
    expect(await Promise.all(['a', 'b'].map((name) => engine.run('decode', name)))).toEqual(['a', 'b']);
  });

  it('ao encerrar, ninguém fica esperando', async () => {
    const { engine } = fakeEngine(() => 'cala');
    const waiting = engine.run('decode', 'a');
    engine.dispose();
    await expect(waiting).rejects.toThrow(EngineStopped);
    await expect(engine.run('decode', 'b')).rejects.toThrow(EngineStopped);
  });
});

describe('lote', () => {
  async function batchOf(names: string[], answer: Parameters<typeof fakeEngine>[0]) {
    const root = place();
    for (const name of names) writeFileSync(join(root, name), 'original');
    const pictures = new Pictures();
    const files = (await pictures.add(names.map((name) => join(root, name)))).pictures.map(({ id }) => pictures.get(id));
    const events: ImageEvent[] = [];
    const { engine, starts } = fakeEngine(answer);
    const batch = new Batch(engine, (event) => events.push(event), () => {});
    const folder = join(root, 'saida');
    const run = () => batch.run({ files, options: DEFAULT_OPTIONS, output: { name: '{nome}', place: 'folder' }, folder });
    const failures = () => events.flatMap((event) => (event.status === 'failed' ? [[files.find(({ id }) => id === event.id)!.name, event.message]] : []));
    return { root, folder, batch, run, failures, starts };
  }
  const file = { data: Buffer.from('nova'), width: 10, height: 5 };
  const named = (name: string, { args }: Request) => String(args[0]).endsWith(name);

  it('um arquivo corrompido no meio não interrompe os outros', async () => {
    const { root, folder, run, failures } = await batchOf(['a.png', 'b.png', 'c.png'], (request) => (named('b.png', request) ? new Error('O arquivo está corrompido ou incompleto.') : file));
    expect(await run()).toEqual({ done: 2, failed: 1, before: 16, after: 8, cancelled: false });
    expect(failures()).toEqual([['b.png', 'O arquivo está corrompido ou incompleto.']]);
    expect(readdirSync(folder).sort()).toEqual(['a.webp', 'c.webp']);
    expect(readFileSync(join(root, 'b.png'), 'utf8')).toBe('original');
  });

  it('um arquivo que derruba o motor é o único que falha', async () => {
    const { folder, run, failures, starts } = await batchOf(['a.png', 'b.png', 'c.png', 'd.png'], (request) => (named('b.png', request) ? 'cai' : file));
    expect(await run()).toMatchObject({ done: 3, failed: 1 });
    expect(failures()).toEqual([['b.png', 'Esta imagem fez o leitor parar.']]);
    expect(readdirSync(folder).sort()).toEqual(['a.webp', 'c.webp', 'd.webp']);
    expect(starts()).toBeGreaterThan(1);
  });

  it('cancelar termina logo, sem gravar o que estava no meio', async () => {
    const { folder, batch, run } = await batchOf(['a.png', 'b.png', 'c.png'], (request) => (named('a.png', request) ? file : 'cala'));
    const running = run();
    while (!existsSync(join(folder, 'a.webp'))) await new Promise((resolve) => setTimeout(resolve, 5));
    batch.cancel();
    expect(await running).toMatchObject({ cancelled: true, failed: 0 });
    expect(readdirSync(folder)).toEqual(['a.webp']);
  });
});

it('cancelar espera o que já estava sendo gravado, e conta', async () => {
  const root = place();
  writeFileSync(join(root, 'a.png'), 'original');
  const pictures = new Pictures();
  const files = (await pictures.add([join(root, 'a.png')])).pictures.map(({ id }) => pictures.get(id));
  const { engine } = fakeEngine(() => ({ data: Buffer.alloc(30_000_000), width: 1, height: 1 }));
  const events: ImageEvent[] = [];
  const batch: Batch = new Batch({ run: (async (task: 'convert', ...args: Parameters<Tasks['convert']>) => {
    const result = await engine.run(task, ...args);
    // Right after the writing begins.
    setTimeout(() => batch.cancel());
    return result;
  }) as Engine['run'] }, (event) => events.push(event), () => {});
  const result = await batch.run({ files, options: DEFAULT_OPTIONS, output: { name: '{nome}', place: 'folder' }, folder: root });
  expect(result.done).toBe(readdirSync(root).filter((name) => name.endsWith('.webp')).length);
  const told = events.length;
  await new Promise((resolve) => setTimeout(resolve, 60));
  expect(events).toHaveLength(told);
});

describe('edições guardadas', () => {
  const original = Buffer.from('a imagem');

  it('só olhar não guarda nada, e a primeira mudança guarda tudo', async () => {
    const folder = place();
    const works = new Works(folder);
    const work = await works.find('a.png', original);
    works.open(work);
    await works.saveThumbnail(work.id, async () => Buffer.from('mini'));
    expect(readdirSync(folder)).toEqual([]);
    await works.save(work.id, covered);
    await works.saveThumbnail(work.id, async () => Buffer.from('mini'));
    const [listed] = await new Works(folder).list();
    expect(listed).toMatchObject({ id: work.id, name: 'a.png' });
    expect(Buffer.from(listed!.thumbnail!).toString()).toBe('mini');
    const again = await new Works(folder).findSaved(work.id);
    expect([again.edits, again.original.toString()]).toEqual([covered, 'a imagem']);
    // The same picture, even with another name, goes on with the same edits.
    expect(await new Works(folder).find('copia.png', original)).toMatchObject({ id: work.id, edits: covered });
    expect((await new Works(folder).find('a.png', Buffer.from('outra'))).edits).toBeNull();
  });

  it('uma miniatura de antes de esconder nunca fica', async () => {
    const folder = place();
    const works = new Works(folder);
    const work = await works.find('a.png', original);
    works.open(work);
    await works.save(work.id, NO_EDITS);
    await works.saveThumbnail(work.id, async () => Buffer.from('mostra'));
    await works.save(work.id, covered);
    expect((await works.list())[0]!.thumbnail).toBeNull();
    // One that was being made when the edits changed.
    let finish = (_: Buffer) => {};
    const late = works.saveThumbnail(work.id, () => new Promise((resolve) => (finish = resolve)));
    await new Promise((resolve) => setTimeout(resolve, 5));
    await works.save(work.id, { ...covered, adjust: { ...NO_ADJUST, blur: 1 } });
    finish(Buffer.from('mostra'));
    await late;
    expect((await works.list())[0]!.thumbnail).toBeNull();
  });

  it('abrir de novo espera o que ainda é gravado, e recusa miniaturas da vez anterior', async () => {
    const folder = place();
    const works = new Works(folder);
    const first = await works.find('a.png', original);
    works.open(first);
    await works.save(first.id, NO_EDITS);
    let finish = (_: Buffer) => {};
    const late = works.saveThumbnail(first.id, () => new Promise((resolve) => (finish = resolve)));
    const saving = works.save(first.id, covered);
    const again = await works.findSaved(first.id);
    expect(again.edits).toEqual(covered);
    await saving;
    works.open(again);
    finish(Buffer.from('mostra'));
    await late;
    expect((await works.list())[0]!.thumbnail).toBeNull();

    const other = works.saveThumbnail(first.id, () => new Promise((resolve) => (finish = resolve)));
    await new Promise((resolve) => setTimeout(resolve, 5));
    works.open(await works.findSaved(first.id));
    finish(Buffer.from('mostra'));
    await other;
    expect((await works.list())[0]!.thumbnail).toBeNull();
  });

  it('a última mudança ganha, e um arquivo estragado não esconde os outros', async () => {
    const folder = place();
    const works = new Works(folder);
    const work = await works.find('a.png', original);
    works.open(work);
    await Promise.all(Array.from({ length: 30 }, (_, index) => works.save(work.id, { ...NO_EDITS, adjust: { ...NO_ADJUST, blur: index } })));
    expect((await works.findSaved(work.id)).edits!.adjust.blur).toBe(29);
    mkdirSync(join(folder, '00000000-0000-4000-8000-000000000000'));
    writeFileSync(join(folder, '00000000-0000-4000-8000-000000000000', 'work.json'), '{"v":1');
    expect(await works.list()).toHaveLength(1);
    writeFileSync(join(folder, work.id, 'original'), 'trocada');
    await expect(works.findSaved(work.id)).rejects.toThrow('não pôde ser lida');
    await works.delete(work.id);
    expect(await works.list()).toEqual([]);
    expect(() => works.get(work.id)).toThrow('não está mais aberta');
    await expect(works.delete('../fora')).rejects.toThrow('inválida');
  });
});

describe('o que a página manda', () => {
  it('edições e pixels só passam com o formato certo', () => {
    expect(validEdits.parse(covered)).toEqual(covered);
    for (const wrong of [
      { ...covered, extra: 1 },
      { ...covered, shapes: [{ type: 'resize', width: 20_000, height: 20_000 }] },
      { ...covered, shapes: [{ type: 'crop', rect: { x: Number.NaN, y: 0, width: 1, height: 1 } }] },
      { ...covered, marks: [{ ...covered.marks[0], color: 'url(x)' }] },
    ]) expect(validEdits.safeParse(wrong).success).toBe(false);
    expect(validPixels.safeParse({ width: 2, height: 2, data: new Uint8Array(16) }).success).toBe(true);
    for (const wrong of [{ width: 2, height: 2, data: new Uint8Array(15) }, { width: 2, height: 2, data: [1] }, { width: 1e6, height: 1e6, data: new Uint8Array(1) }]) expect(validPixels.safeParse(wrong).success).toBe(false);
  });
});
