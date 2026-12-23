import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { afterAll, describe, expect, it, vi } from 'vitest';
import type { AgentProvider, StartOptions } from '@platform/main/providers/types';
import { adjustPrompt, createPrompt, drawingsIn, readAnswer } from '@tool/main/ai';
import { cleanSvg } from '@tool/main/clean';
import { Creator } from '@tool/main/create';
import { decodeSvg, importSvg } from '@tool/main/import';
import { checkSteps, Library } from '@tool/main/library';
import * as valid from '@tool/main/validation';
import type { CreateRequest } from '@tool/shared/drawing';

const folder = mkdtempSync(join(tmpdir(), 'svg-icons-'));
const libraries: Library[] = [];
afterAll(() => {
  libraries.forEach((library) => library.close());
  rmSync(folder, { recursive: true, force: true });
});
const open = (name: string) => {
  const library = new Library(join(folder, `${name}.db`));
  libraries.push(library);
  return library;
};

const request: CreateRequest = { description: 'uma casa', style: 'line', grid: 24, colors: [], variations: 2, image: null, like: null };
const svg = (inside: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">${inside}</svg>`;
const ai = { provider: 'codex' as const, model: null, effort: null };

/** An AI that answers `pieces`, one after the other. */
function fakeAi(pieces: string[], end: 'answers' | 'hangs' | 'falls' = 'answers') {
  const start = vi.fn(async ({ emit }: StartOptions) => ({
    send: vi.fn(async () => {
      for (const delta of pieces) emit({ type: 'text', id: 'a', delta });
      if (end === 'answers') emit({ type: 'turn-ended' });
      if (end === 'falls') emit({ type: 'closed', error: 'caiu' });
    }),
    interrupt: vi.fn(async () => {}),
    close: vi.fn(async () => {}),
  }));
  const provider = { start } as unknown as AgentProvider;
  return { claude: provider, codex: provider };
}

describe('biblioteca', () => {
  it('guarda, acha sem acentos, e lembra dos passos', () => {
    const library = open('guarda');
    const { id } = library.add({ name: 'Chaminé', svg: 'a', prompt: 'Uma casa com fumaça', kept: true, label: 'x' });
    library.add({ name: 'Foguete', svg: 'b', prompt: null, kept: true, label: 'x' });
    expect(library.list('', 1)).toMatchObject({ total: 2, drawings: [{ name: 'Foguete' }] });
    expect(library.list('chamine FUMACA', 9).drawings.map(({ name }) => name)).toEqual(['Chaminé']);
    expect(library.list('100%_', 9).total).toBe(0);
    const content = { name: 'Casinha', steps: [{ svg: 'a', label: '' }, { svg: 'c', label: 'Cor' }], at: 1, code: '<svg' };
    library.save(id, content);
    library.close();
    const again = open('guarda');
    libraries.splice(libraries.indexOf(library), 1);
    expect(again.get(id)).toEqual({ id, prompt: 'Uma casa com fumaça', ...content });
    expect(again.list('casinha', 9).drawings[0]).toMatchObject({ svg: 'c' });
    again.remove(id);
    expect(() => again.get(id)).toThrow('não existe mais');
  });

  it('apagar uma criação mantém o que foi para a biblioteca', () => {
    const library = open('criacao');
    const creation = library.addCreation(request);
    const [first, second] = ['a', 'b'].map((name) => library.add({ name, svg: name, prompt: 'p', creation: creation.id, kept: false, label: 'x' }));
    expect(library.list('', 9).total).toBe(0);
    library.keep(first!.id);
    expect(library.creations(9)).toMatchObject({ total: 1, creations: [{ id: creation.id, request, drawings: [{ name: 'a', kept: true }, { name: 'b', kept: false }] }] });
    library.removeCreation(creation.id);
    expect(library.creations(9)).toEqual({ creations: [], total: 0 });
    expect(library.list('', 9).drawings.map(({ name }) => name)).toEqual(['a']);
    expect(() => library.get(second!.id)).toThrow();
  });
});

it('conta as criações que não cabem na lista', () => {
  const library = open('muitas');
  const ids = Array.from({ length: 5 }, () => library.addCreation(request).id);
  const { creations, total } = library.creations(2);
  expect(total).toBe(5);
  expect(creations.map(({ id }) => id)).toEqual(ids.reverse().slice(0, 2));
});

it('só guarda passos que podem ser abertos de novo', () => {
  const step = (inside: string) => ({ svg: svg(inside), label: '' });
  const content = { name: 'a', at: 0, code: '<pela metade' };
  expect(() => checkSteps({ ...content, steps: [step('<g>')] }, [])).toThrow('Aqui deveria fechar');
  const checked = checkSteps({ ...content, steps: [step('<script/><g/>')] }, []);
  expect(checked.steps[0]!.svg).not.toContain('script');
  expect(checked.code).toBe('<pela metade');
  // Those that were there are not read again at each change.
  const kept = step('<g>');
  expect(checkSteps({ ...content, steps: [kept] }, [kept]).steps).toEqual([kept]);
});

describe('a conversa com a IA', () => {
  it('acha os desenhos no meio do texto, mesmo incompleto', () => {
    const [a, b] = [svg('<path d="M0 0"/>'), '<svg viewBox="0 0 9 9"><svg x="1"/><svg><g/></svg></svg>'];
    expect(drawingsIn(`Aqui:\n\`\`\`svg\n${a}\n\`\`\`\ne ${b} e <svg viewBox="0 0 1 1"><path`)).toEqual([a, b]);
    expect(drawingsIn('</svg> nada')).toEqual([]);
  });

  it('confere o que ela escreveu', () => {
    expect(readAnswer(svg('<title>Casa</title><script>alert(1)</script><path d="M0 0"/>'))).toEqual({ title: 'Casa', svg: `${svg('\n  <path d="M0 0"/>\n')}\n` });
    expect(() => readAnswer(svg('<script/>'))).toThrow('vazio');
  });

  it('pede o que o usuário escolheu', () => {
    const line = createPrompt({ ...request, colors: ['#ff0000'] }, null);
    expect(line).toContain('Desenhe em SVG: uma casa');
    expect(line).toContain('viewBox="0 0 24 24"');
    expect(line).toContain('stroke="#ff0000", stroke-width="2"');
    expect(line).toContain('Faça 2 variações');
    expect(createPrompt({ ...request, grid: 16 }, null)).toContain('stroke-width="1.5"');
    const other = createPrompt({ ...request, style: 'solid', variations: 1, image: { id: 'i', name: 'n' } }, '<svg id="outro"/>');
    expect(other).toContain('fill="currentColor"');
    expect(other).toContain('imagem anexada');
    expect(other).toContain('<svg id="outro"/>');
    expect(other).not.toContain('variações');
    expect(adjustPrompt('<svg/>', 'mais fino')).toContain('O que mudar: mais fino');
  });

  it('guarda cada variação assim que fica pronta, e as que chegaram antes de uma falha', async () => {
    const library = open('parcial');
    const seen: string[] = [];
    const text = svg('<title>Um</title><path d="M0 0"/>');
    const creator = new Creator({ providers: fakeAi([text.slice(0, 50), text.slice(50), '\n', svg('<path d="M1 1"')], 'falls'), library, cwd: '.', onVariation: (job, { name }) => seen.push(`${job} ${name}`) });
    const creation = await creator.create('j', request, ai, [], null);
    expect(creation.drawings.map(({ name }) => name)).toEqual(['Um']);
    expect(seen).toEqual(['j Um']);
    expect(library.creations(9).total).toBe(1);
  });

  it('ignora variações a mais e diz por que nenhuma serviu', async () => {
    const library = open('nenhuma');
    const make = (pieces: string[]) => new Creator({ providers: fakeAi(pieces), library, cwd: '.', onVariation: () => {} }).create('j', request, ai, [], null);
    expect((await make(Array(4).fill(svg('<g/>')))).drawings).toHaveLength(2);
    await expect(make(['Não posso ajudar.'])).rejects.toThrow('sem nenhum desenho');
    await expect(make(['<svg viewBox="0 0 1 1"><g></svg>'])).rejects.toThrow('Aqui deveria fechar <g>');
    expect(library.creations(9).total).toBe(1);
  });

  it('para quando o usuário cancela', async () => {
    const library = open('cancela');
    const creator = new Creator({ providers: fakeAi(['oi'], 'hangs'), library, cwd: '.', onVariation: () => {} });
    const job = creator.create('j', request, ai, [], null);
    await expect(creator.create('j', request, ai, [], null)).rejects.toThrow('em andamento');
    creator.cancel('j');
    await expect(job).rejects.toThrow('Cancelado');
    expect(library.creations(9).total).toBe(0);
  });
});

describe('importar', () => {
  it('lê outros alfabetos e arquivos comprimidos', () => {
    const text = svg('<title>Açaí</title><path d="M0 0"/>');
    const latin = Buffer.from(`<?xml version="1.0" encoding="ISO-8859-1"?>${text}`, 'latin1');
    for (const data of [Buffer.from(text), latin, Buffer.from(`\ufeff${text}`, 'utf16le'), gzipSync(text)]) expect(decodeSvg(data)).toContain('Açaí');
    expect(() => decodeSvg(gzipSync(Buffer.alloc(9_000_000, 32)))).toThrow('grande demais');
  });

  it('usa o nome do arquivo e conta o que tirou', () => {
    const data = Buffer.from(svg('<script/><path d="M0 0"/>'));
    expect(importSvg('Logo da loja.SVG', data)).toMatchObject({ name: 'Logo da loja', removed: { script: 1 } });
    expect(() => importSvg('x.svg', Buffer.from(svg('<script/>')))).toThrow('Não sobrou nada');
  });
});

describe('limpar', () => {
  it('encurta sem trocar as formas nem trazer nada de volta', () => {
    const before = svg('<g><g><rect x="1.123456" y="2" width="3" height="4" fill="#ff0000" stroke="none"/></g></g><path fill="currentColor" d="M 1.23456 2.34567 L 10.98765 2.34567 L 10.98765 9"/><g/>');
    const after = cleanSvg(before, 2);
    expect(after.length).toBeLessThan(before.length);
    expect(after).toContain('<rect ');
    expect(after).toContain('x="1.12"');
    expect(after).toContain('currentColor');
    expect(after).toMatch(/viewBox="0 0 24 24"/);
    expect(cleanSvg(svg('<script>alert(1)</script><path d="M0 0h1"/>'), 2)).not.toContain('script');
  });

  it('nunca devolve um maior', () => {
    const small = cleanSvg(svg('<path d="M0 0h1"/>'), 2);
    expect(cleanSvg(small, 2)).toBe(small);
  });
});

it('o que a página manda é conferido', () => {
  const step = { svg: '<svg/>', label: '' };
  expect(valid.content.safeParse({ name: 'a', steps: [step], at: 0, code: null }).success).toBe(true);
  expect(valid.content.safeParse({ name: 'a', steps: [step], at: 1, code: null }).success).toBe(false);
  expect(valid.content.safeParse({ name: '  ', steps: [step], at: 0, code: null }).success).toBe(false);
  expect(valid.request.safeParse({ ...request, colors: ['red" onload="x'] }).success).toBe(false);
  expect(valid.request.safeParse({ ...request, variations: 40 }).success).toBe(false);
  expect(valid.png.safeParse({ width: 100_000, background: null, ink: '#000000' }).success).toBe(false);
  expect(valid.sets.safeParse(['../x']).success).toBe(false);
});
