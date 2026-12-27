import { mkdir, mkdtemp, open, readdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PNG } from 'pngjs';
import { describe, expect, it, vi } from 'vitest';

vi.mock('electron', () => ({}));

import type { Bitmap } from '../src/main/compare/picture';
import { compareCaptures, follow, sinceLast } from '../src/main/review';
import { toHtml, toMarkdown } from '../src/main/report';
import { Store } from '../src/main/store';
import * as valid from '../src/main/validation';
import { measured, statusOf, type Finding, type Project, type Run, type ScreenResult, type Step } from '../src/shared/model';
import { screenFor, stateOf } from '../src/shared/screens';
import { addStep, describeStep } from '../src/shared/steps';
import { toUrl } from '../src/renderer/url';
import { box, image, page, text } from './looks';

const finding = (key: string, change: Partial<Finding> = {}): Finding => ({ key, property: 'background', subject: 'Botão “Salvar”', text: 'O fundo é outro', expected: '#111111', actual: '#222222', severity: 'medium', reference: { x: 10, y: 20, width: 30, height: 40 }, target: { x: 10, y: 20, width: 30, height: 40 }, isNew: false, opinion: null, ...change });
const screenResult = (change: Partial<ScreenResult> = {}): ScreenResult => ({ screenId: 'tela', title: 'Lista', width: 100, height: 100, error: null, images: { reference: 'r.png', target: 't.png', difference: 'd.png' }, difference: 0.1, findings: [], resolved: [], notes: [], controls: [], summary: null, ...change });
const project = (change: Partial<Project> = {}): Project => ({
  id: 'p1', name: 'Loja', reference: { kind: 'canvas', source: 'x.zip', boards: [], notes: [], online: false, readAt: 1 }, target: { kind: 'site', url: 'http://localhost:3000/' }, screens: [], decisions: {}, createdAt: 1, updatedAt: 1, ...change,
});
const bitmap = (width: number, height: number, changed: { x: number; y: number; side: number } | null = null) => {
  const data = new Uint8Array(width * height * 4).fill(255);
  if (changed) for (let y = changed.y; y < changed.y + changed.side; y += 1) for (let x = changed.x; x < changed.x + changed.side; x += 1) data.set([200, 0, 0, 255], (y * width + x) * 4);
  return { width, height, data };
};

describe('camadas juntas', () => {
  const looks = [page(200, 200), box([20, 20, 100, 60]), text('Oi', [30, 30, 20, 20], { parent: 1 }), image([140, 20, 32, 32], { name: 'Logo' })];

  it('a imagem só conta onde as medidas não explicam', () => {
    const plain = { looks, bitmap: bitmap(200, 200) };
    const { differences } = compareCaptures(plain, { looks, bitmap: bitmap(200, 200, { x: 60, y: 120, side: 24 }) }, []);
    expect(differences.map(({ property, subject }) => [property, subject])).toEqual([['visual', 'Área em 56, 120']]);
    // The same change where something is known to have moved.
    const moved = looks.map((look, at) => (at === 3 ? { ...look, rect: { ...look.rect, x: 160 } } : look));
    expect(compareCaptures(plain, { looks: moved, bitmap: bitmap(200, 200, { x: 150, y: 54, side: 8 }) }, []).differences.map(({ property }) => property)).toEqual(['space-left']);
  });

  // The same words with the two builds of a font that Google serves, as they were drawn in two reviews.
  it('letras uma fração de pixel ao lado não são uma diferença, e um risco sobre elas é', async () => {
    const drawn = async (name: string, line = -1): Promise<Bitmap> => {
      const { width, height, data } = PNG.sync.read(await readFile(new URL(`fixtures/letters/${name}.png`, import.meta.url)));
      if (line >= 0) for (let x = 90; x < 130; x += 1) data.set([74, 92, 84], (line * width + x) * 4);
      return { width, height, data };
    };
    const words = [page(272, 32), text('Café do Largo, retirada às 10:00', [8, 4, 240, 24])];
    const compare = (looks: typeof words, target: Bitmap) => compareCaptures({ looks, bitmap: one }, { looks, bitmap: target }, []).differences.map(({ property, subject }) => [property, subject]);
    const one = await drawn('one-build');
    expect(compare(words, await drawn('other-build'))).toEqual([]);
    for (const line of [14, 17, 20]) expect(compare(words, await drawn('other-build', line))).toEqual([['visual', 'Texto “Café do Largo, retirada às 10:00”']]);
    // Neither the picture nor the share tell about what is not a difference.
    const { image: seen, share } = compareCaptures({ looks: words, bitmap: one }, { looks: words, bitmap: await drawn('other-build') }, []).picture;
    expect([share < 0.0005, seen.data.filter((value, at) => at % 4 === 0 && value === 255 && seen.data[at + 1] === 40).length < 5]).toEqual([true, true]);
    // A line that is hardly darker than the paper is still something new.
    const ruled = { width: one.width, height: one.height, data: Uint8Array.from(one.data) };
    for (let y = 6; y < 26; y += 1) ruled.data.set([213, 215, 214], (y * one.width + 244) * 4);
    expect(compare(words, ruled)).toEqual([['visual', 'Texto “Café do Largo, retirada às 10:00”']]);
    // Only letters may drift: in a drawing it is a change.
    expect(compare(words.slice(0, 1), await drawn('other-build'))).toHaveLength(1);
  });

  it('um desenho diferente no mesmo lugar', () => {
    const { differences } = compareCaptures({ looks, bitmap: bitmap(200, 200) }, { looks, bitmap: bitmap(200, 200, { x: 144, y: 24, side: 24 }) }, []);
    expect(differences.map(({ property, subject }) => [property, subject])).toEqual([['image', 'Imagem “Logo”']]);
  });

  it('o que está em uma área ignorada não é contado', () => {
    const without = looks.filter(({ kind }) => kind !== 'image');
    const sides = [{ looks, bitmap: bitmap(200, 200) }, { looks: without, bitmap: bitmap(200, 200, { x: 144, y: 24, side: 24 }) }] as const;
    expect(compareCaptures(...sides, []).differences.map(({ property }) => property)).toEqual(['missing']);
    expect(compareCaptures(...sides, [{ x: 130, y: 10, width: 60, height: 60 }]).differences).toEqual([]);
  });
});

it('o que é novo, o que continua e o que foi resolvido', () => {
  const last = screenResult({ findings: [finding('a'), finding('b'), finding('observation|x|0', { property: 'observation' })] });
  const { findings, resolved } = sinceLast([finding('b'), finding('c')], last);
  expect(findings.map(({ key, isNew }) => [key, isNew])).toEqual([['b', false], ['c', true]]);
  expect(resolved.map(({ key }) => key)).toEqual(['a']);
  expect(sinceLast([finding('a')], null)).toEqual({ findings: [finding('a')], resolved: [] });
});

it('um achado ignorado volta quando a medida muda, menos quando é um texto', () => {
  const [one, other] = [finding('a'), finding('a', { actual: '#333333' })];
  const decisions = { 'tela/a': { status: 'ignored' as const, comment: '', measured: measured(one) } };
  expect([statusOf('tela', one, decisions), statusOf('tela', other, decisions), statusOf('tela', one, {})]).toEqual(['ignored', 'open', 'open']);
  expect(statusOf('tela', { ...other, property: 'text' }, decisions)).toBe('ignored');
  expect(statusOf('tela', other, { 'tela/a': { ...decisions['tela/a'], status: 'accepted' } })).toBe('accepted');
  // The same defect on another screen is still to be decided.
  expect(statusOf('outra', one, decisions)).toBe('open');
});

describe('passos', () => {
  const on = { role: 'textbox', name: 'Nome', text: '', path: '#nome', x: 1, y: 1 };
  const typed = (id: string, value: string, change: Partial<Extract<Step, { do: 'type' }>> = {}): Step => ({ do: 'type', id, on, text: value, secret: false, risky: false, ...change });

  it('digitar vira um passo só', () => {
    const steps = ['M', 'Ma', 'Mar'].reduce((all, value, index) => addStep(all, typed(String(index), value)), [] as Step[]);
    expect(steps).toEqual([typed('0', 'Mar')]);
    expect(addStep(steps, typed('9', 'x', { on: { ...on, path: '#outro' } }))).toHaveLength(2);
  });

  it('para no passo que falhou, e diz qual', async () => {
    const waits: string[] = [];
    const act = vi.fn(async (step: { do: string }) => {
      if (step.do === 'press') throw new Error('não deu');
      return 'path' as const;
    });
    const wait = async (words: string) => void waits.push(words);
    expect(await follow({ act }, [typed('1', 'Maria'), typed('2', '', { secret: true })], wait)).toEqual(['Passo 1, digitar “Maria” em “Nome”: o elemento mudou de nome, e foi achado pelo lugar.']);
    // The user types it. The tool only puts the cursor there.
    expect(waits).toEqual(['Digite em “Nome” na janela da aplicação e continue.']);
    expect(act.mock.calls.at(-1)).toEqual([{ do: 'click', on }]);
    await expect(follow({ act }, [{ do: 'press', key: 'Enter', id: '1', risky: false }], wait)).rejects.toThrow('Passo 1 (Apertar Enter): não deu');
  });

  it('o clique de um estado pergunta antes, quando não tem volta', () => {
    const screen = screenFor({ id: 'a', title: 'Pedidos', page: null, kind: 'page', scrolls: true, scale: 1, width: 1280, height: 800 }, 'http://localhost/');
    const asks = (action: 'hover' | 'click', name: string, isSite = false) => {
      const { referenceSteps, steps } = stateOf(screen, action, { ...on, name }, isSite);
      return [referenceSteps[0]!.risky, steps[0]!.risky];
    };
    expect([asks('click', 'Excluir pedido'), asks('click', 'Excluir pedido', true), asks('hover', 'Excluir pedido', true), asks('click', 'Conta', true)]).toEqual([[false, true], [true, true], [false, false], [false, false]]);
  });

  it('o texto de uma senha não é guardado nem que a página mande', () => {
    const screen = { id: 'a', title: 'A', boardId: 'b', width: 100, height: 100, referenceSteps: [], url: 'http://localhost/', steps: [typed('1', 'segredo', { secret: true })], ignored: [] };
    expect(JSON.stringify(valid.screens.parse([screen]))).not.toContain('segredo');
    expect(() => valid.screens.parse([{ ...screen, url: 'javascript:alert(1)' }])).toThrow();
    expect(() => valid.address.parse('https://maria:segredo@loja.com/')).toThrow('sem o usuário e a senha');
    expect(['https://maria:segredo@loja.com', 'maria@loja.com'].map(toUrl)).toEqual([null, null]);
    expect(describeStep(typed('1', '', { secret: true }))).toBe('Você digita em “Nome”');
  });
});

describe('guardar', () => {
  it('guarda mesmo com o arquivo aberto por um instante, e sem deixar rascunhos', async () => {
    const root = await mkdtemp(join(tmpdir(), 'designer-review-'));
    const store = new Store(root);
    await store.create(project());
    const reader = await open(join(root, 'p1', 'project.json'));
    // The error is taken as it comes: without the insistence it arrives before the file is let go.
    const saved = store.change('p1', (current) => ({ ...current, name: 'Outra' })).then(({ name }) => name, (error: NodeJS.ErrnoException) => error.code);
    await new Promise((resolve) => setTimeout(resolve, 150));
    await reader.close();
    expect(await saved).toBe('Outra');
    expect((await store.read('p1')).name).toBe('Outra');
    expect(await readdir(join(root, 'p1'))).toEqual(['project.json']);
  });

  it('mudanças ao mesmo tempo não se atropelam, e nada fica pela metade', async () => {
    const root = await mkdtemp(join(tmpdir(), 'designer-review-'));
    const store = new Store(root);
    await store.create(project());
    await Promise.all(Array.from({ length: 20 }, (_, index) => store.change('p1', (current) => ({ ...current, decisions: { ...current.decisions, [`k${index}`]: { status: 'accepted', comment: '', measured: '' } } }))));
    expect(Object.keys((await store.read('p1')).decisions)).toHaveLength(20);
    expect(await readdir(join(root, 'p1'))).toEqual(['project.json']);
    await expect(store.change('p1', () => { throw new Error('falhou'); })).rejects.toThrow('falhou');
    expect((await store.change('p1', (current) => ({ ...current, name: 'Outra' }))).name).toBe('Outra');
    // One that is damaged stays out of the list and on the disk.
    await store.create(project({ id: 'p2' }));
    await writeFile(join(root, 'p2', 'project.json'), '{');
    expect((await store.list()).map(({ id }) => id)).toEqual(['p1']);
    expect(await readFile(join(root, 'p2', 'project.json'), 'utf8')).toBe('{');
    expect(() => store.folderOf('../fora')).toThrow();
  });

  it('o que não poderia ser lido de novo não é guardado', async () => {
    const root = await mkdtemp(join(tmpdir(), 'designer-review-'));
    const store = new Store(root);
    const board = { id: 'x.png', title: 'Ícone', page: null, kind: 'image' as const, scrolls: false, scale: 1, width: 24, height: 90_000 };
    const screens = [screenFor(board, 'http://localhost:3000/')];
    expect([screens[0]!.width, screens[0]!.height]).toEqual([24, 20_000]);
    await store.create(project({ screens }));
    expect((await store.list())[0]!.screens).toEqual(screens);
    await expect(store.change('p1', (current) => ({ ...current, screens: [{ ...screens[0]!, width: 0 }] }))).rejects.toThrow('Isto não pode ser guardado: screens.0.width');
    await expect(store.create(project({ id: 'p3', screens: Array.from({ length: 501 }, () => screens[0]!) }))).rejects.toThrow('O limite é 500');
    expect((await store.list()).map(({ id }) => id)).toEqual(['p1']);
    expect(await readdir(root)).toEqual(['p1']);
  });

  it('o protótipo em uso volta quando o novo não pode ficar no lugar', async () => {
    const store = new Store(await mkdtemp(join(tmpdir(), 'designer-review-')));
    await store.create(project());
    const [current, draft] = [store.referenceOf('p1'), join(store.folderOf('p1'), 'reference-novo')];
    const put = async (folder: string, content: string) => (await mkdir(folder), await writeFile(join(folder, 'a.html'), content));
    const inUse = () => readFile(join(current, 'a.html'), 'utf8');
    await put(current, 'antigo');
    await put(draft, 'novo');
    await expect(store.replaceReference('p1', draft, () => { throw new Error('disco cheio'); })).rejects.toThrow('disco cheio');
    expect(await inUse()).toBe('antigo');
    await expect(store.replaceReference('p1', draft, (now) => now)).rejects.toThrow('ENOENT');
    expect(await inUse()).toBe('antigo');
    await put(draft, 'novo');
    await store.replaceReference('p1', draft, (now) => ({ ...now, name: 'Nova' }));
    expect([await inUse(), (await store.read('p1')).name, (await readdir(store.folderOf('p1'))).sort()]).toEqual(['novo', 'Nova', ['project.json', 'reference']]);
  });

  it('só as últimas execuções ficam, e a última de cada tela', async () => {
    const store = new Store(await mkdtemp(join(tmpdir(), 'designer-review-')));
    const tela = screenFor({ id: 'a', title: 'A', page: null, kind: 'page', scrolls: false, scale: 1, width: 10, height: 10 }, 'http://localhost/');
    await store.create(project({ screens: [tela] }));
    for (let at = 1; at <= 23; at += 1) {
      const run = { id: `${1000 + at}-a`, at: 1000 + at, screens: at === 2 ? [screenResult({ screenId: tela.id })] : [] };
      await mkdir(store.runFolder('p1', run.id), { recursive: true });
      await store.saveRun('p1', run);
    }
    await store.removeOldRuns('p1');
    const runs = await store.runs('p1');
    expect([runs.length, runs[0]!.at, runs.at(-1)!.at]).toEqual([21, 1023, 1002]);
  });
});

describe('relatório', () => {
  const evil = '<img src=x onerror=alert(1)> [clique](javascript:x)';
  const run: Run = { id: '1-a', at: Date.UTC(2026, 11, 23, 15), screens: [screenResult({ findings: [finding('a', { subject: evil }), finding('b', { severity: 'high', opinion: { verdict: 'defect', why: evil } }), finding('c')] }), screenResult({ title: 'Pedido', error: 'Não abriu' })] };
  const about = project({ decisions: { 'tela/a': { status: 'accepted', comment: evil, measured: '' }, 'tela/c': { status: 'ignored', comment: '', measured: measured(finding('c')) } } });
  const png = Buffer.alloc(48);
  png.writeUInt32BE(200, 16);
  png.writeUInt32BE(100, 20);

  it('o texto das páginas não vira código', async () => {
    const html = await toHtml(about, run, async () => `data:image/png;base64,${png.toString('base64')}`);
    expect(html).not.toContain('<img src=x');
    expect(html).toContain('left:5.000%;top:20.000%;width:15.000%;height:40.000%');
    expect(html).toContain('Não abriu');
    const markdown = toMarkdown(about, run);
    expect(markdown).not.toMatch(/(^|[^\\])(<img|\]\(javascript)/);
    expect(markdown).toContain('2 achados, e 1 ignorado');
    // The most serious first.
    expect(markdown.indexOf('(alta')).toBeLessThan(markdown.indexOf('(média'));
  });
});

it('endereços digitados', () => {
  expect(['localhost:3000', 'loja.com.br', ' https://a.b/c ', '127.0.0.1:80/x', 'file:///c:/x', 'javascript:alert(1)', 'duas palavras', ''].map(toUrl)).toEqual(['http://localhost:3000/', 'https://loja.com.br/', 'https://a.b/c', 'http://127.0.0.1/x', null, null, null, null]);
});
