import { describe, expect, it } from 'vitest';
import { addStep, MAX_STEPS, MAX_STEPS_LENGTH, type Step } from '@tool/shared/drawing';
import { INK, paletteOf, replaceColor, toHex, UNSAID, usesInk } from '@tool/shared/svg/colors';
import { composeIcon, fit, fitInside, sized, takeTitle } from '@tool/shared/svg/compose';
import { readSvg, type SvgElement } from '@tool/shared/svg/read';
import { setEnds, setStrokeWidth, strokeOf } from '@tool/shared/svg/stroke';
import { writeSvg } from '@tool/shared/svg/write';

const read = (inside: string, attributes = '') => readSvg(`<svg viewBox="0 0 24 24" ${attributes}>${inside}</svg>`).root;

describe('cores', () => {
  it('entende as formas de escrever uma cor', () => {
    expect(['red', '#F00', '#ff0000', 'rgb(255,0,0)', 'rgb(100% 0% 0%)', 'hsl(0 100% 50%)', 'rgba(255,0,0,1)', 'hsl(360deg, 100%, 50%)'].map(toHex)).toEqual(Array(8).fill('#ff0000'));
    expect(toHex('rgb(0 0 0 / 50%)')).toBe('#00000080');
    expect(toHex('#0008')).toBe('#00000088');
    expect(toHex('hsl(210, 50%, 40%)')).toBe('#336699');
    expect(['var(--x)', 'none', 'toString', '#12345', 'rgb(a,b,c)', 'oklch(0.5 0.1 20)'].map(toHex)).toEqual(Array(6).fill(null));
  });

  it('lista cada cor uma vez, com o preto que ninguém escreveu', () => {
    const root = read('<path fill="red" stroke="#F00" d="M0 0"/><g fill="none"><path stroke="currentColor" d="M0 0"/></g><circle r="2"/><stop stop-color="#00f8"/>');
    expect(paletteOf(root)).toEqual([
      { key: '#ff0000', hex: '#ff0000', uses: 2 },
      { key: INK, hex: '#000000', uses: 1 },
      { key: '#0000ff88', hex: '#0000ff', uses: 1 },
      { key: UNSAID, hex: '#000000', uses: 1 },
    ]);
    expect(paletteOf(read('<path d="M0 0"/>', 'fill="none"'))).toEqual([]);
  });

  it('troca uma cor em todo lugar e mantém a transparência', () => {
    const root = read('<path fill="red" d="M0 0"/><path stroke="#f008" d="M0 0"/>');
    expect(writeSvg(replaceColor(root, '#ff0000', '#00ff00'))).toContain('<path fill="#00ff00" d="M0 0"/>');
    expect(writeSvg(replaceColor(root, '#ff000088', '#00ff00'))).toContain('stroke="#00ff0088"');
    expect(root.children).toHaveLength(2);
    expect(writeSvg(root)).toContain('red');
    expect(usesInk(replaceColor(root, '#ff0000', 'currentColor'))).toBe(true);
  });

  it('não mexe nas máscaras, onde a cor diz o que aparece', () => {
    const root = read('<mask id="m"><rect fill="#fff" width="9" height="9"/><circle r="3"/></mask><path mask="url(#m)" d="M0 0"/><path fill="white" d="M1 1"/>');
    expect(paletteOf(root).map(({ key, uses }) => [key, uses])).toEqual([['#ffffff', 1], [UNSAID, 1]]);
    expect(writeSvg(replaceColor(root, '#ffffff', '#123456'))).toContain('<rect fill="#fff"');
    const painted = writeSvg(replaceColor(root, UNSAID, '#123456'));
    expect(painted).toContain('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="#123456">');
    expect(painted).toContain('<mask id="m" fill="#000">');
  });
});

describe('linhas', () => {
  const widths = (root: SvgElement) => [...writeSvg(root).matchAll(/stroke-width="([^"]+)"/g)].map(([, width]) => width);
  it('mudam na mesma proporção', () => {
    const root = read('<path stroke-width="2" d="M0 0"/><path stroke-width="2px" d="M0 0"/><path stroke-width="1" d="M0 0"/>', 'stroke="red"');
    expect(strokeOf(root)).toEqual({ width: 2, ends: 'straight' });
    expect(widths(setStrokeWidth(root, 3))).toEqual(['3', '3', '1.5']);
  });

  it('contam pelo que é desenhado, com o que vem dos grupos', () => {
    // The thin width is written twice and drawn once.
    const root = read('<g stroke-width="4"><path d="M0 0"/><path d="M0 0"/></g><g stroke-width="1"><path stroke-width="1" d="M0 0"/></g><path stroke="none" stroke-width="9" d="M0 0"/>', 'stroke="red"');
    expect(strokeOf(root)?.width).toBe(4);
    const only = read('<rect width="2" height="2"/><path stroke="blue" stroke-width="2" d="M0 0"/>');
    expect(strokeOf(setStrokeWidth(only, 3))?.width).toBe(3);
    expect(widths(setStrokeWidth(only, 3))).toEqual(['3']);
  });

  it('sem espessura escrita valem 1, e sem linhas não há o que mudar', () => {
    const root = read('<path stroke="red" d="M0 0"/><path stroke="red" d="M1 1"/><path stroke="red" stroke-width="3" d="M0 0"/>');
    expect(strokeOf(root)?.width).toBe(1);
    expect(widths(setStrokeWidth(root, 2.5))).toEqual(['2.5', '7.5']);
    expect(strokeOf(read('<path stroke="none" d="M0 0"/>'))).toBeNull();
    expect(strokeOf(read('<path d="M0 0"/>', 'stroke-width="2"'))).toBeNull();
  });

  it('trocam as pontas de todas', () => {
    const root = read('<path stroke="red" stroke-linecap="square" d="M0 0"/>');
    expect(strokeOf(setEnds(root, 'round'))?.ends).toBe('round');
    expect(writeSvg(setEnds(setEnds(root, 'round'), 'straight'))).not.toContain('linecap');
  });
});

describe('compor', () => {
  const root = read('<title> Casa  azul </title><path d="M0 0"/>', 'width="24" fill="currentColor"');
  it('separa o nome do desenho', () => {
    const { title, root: rest } = takeTitle(root);
    expect(title).toBe('Casa azul');
    expect(writeSvg(rest)).not.toContain('title');
    expect(takeTitle(rest).title).toBeNull();
  });

  it('dá tamanho, proporção, fundo e margem', () => {
    expect(sized(root, 48, 48, '#ff0000')).toContain('width="48" fill="currentColor" height="48" color="#ff0000"');
    expect(fit(readSvg('<svg viewBox="0 0 200 50"/>').root, 100)).toEqual({ width: 100, height: 25 });
    const tall = readSvg('<svg viewBox="0 0 1 100"/>').root;
    expect(fitInside(tall, 16)).toEqual({ width: 1, height: 16 });
    expect(fitInside(readSvg('<svg viewBox="0 0 200 50"/>').root, 64)).toEqual({ width: 64, height: 16 });
    const icon = composeIcon(root, 64, { background: '#112233', scale: 0.5, corner: 0.2, ink: '#ffffff' });
    expect(icon).toContain('viewBox="0 0 1000 1000" width="64" height="64"');
    expect(icon).toContain('<rect width="1000" height="1000" rx="200" fill="#112233"/>');
    expect(icon).toMatch(/<svg viewBox="0 0 24 24" width="500" fill="currentColor" x="250" y="250" height="500" color="#ffffff">/);
  });
});

describe('desfazer', () => {
  const step = (svg: string): Step => ({ svg, label: svg });
  it('guarda cada passo e esquece os que foram desfeitos', () => {
    let state = { steps: [step('a')], at: 0 };
    state = addStep(state, step('b'));
    state = addStep(state, step('c'));
    expect(addStep(state, step('c'))).toEqual(state);
    expect(addStep({ ...state, at: 1 }, step('d'))).toEqual({ steps: ['a', 'b', 'd'].map(step), at: 2 });
  });

  it('junta o que ainda está sendo arrastado, sem perder como veio', () => {
    const start = { steps: [step('a')], at: 0 };
    const dragged = addStep(addStep(start, step('b'), true), step('c'), true);
    expect(dragged).toEqual({ steps: ['a', 'c'].map(step), at: 1 });
  });

  it('esquece os mais antigos, menos o primeiro', () => {
    let state = { steps: [step('primeiro')], at: 0 };
    for (let i = 0; i < 100; i += 1) state = addStep(state, step(`${i}`));
    expect(state.steps).toHaveLength(MAX_STEPS);
    expect(state.steps[0]!.svg).toBe('primeiro');
    expect(state.steps.at(-1)!.svg).toBe('99');
    for (let i = 0; i < 9; i += 1) state = addStep(state, step(`${i}`.repeat(900_000)));
    expect(state.steps.reduce((sum, { svg }) => sum + svg.length, 0)).toBeLessThanOrEqual(MAX_STEPS_LENGTH);
  });
});
