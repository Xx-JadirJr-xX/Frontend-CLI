import { describe, expect, it } from 'vitest';
import { movePoint, moveRect, NO_ADJUST, NO_EDITS, sizeOf, withAngle, withShape, type Edits, type Mark, type Point, type Shape } from '@tool/shared/edits';
import { applyAdjust } from '@tool/shared/pixels/adjust';
import type { Pixels } from '@tool/shared/pixels';
import { hide } from '@tool/shared/pixels/hide';
import { Renderer, smallerCopy } from '@tool/shared/pixels/render';
import { resize } from '@tool/shared/pixels/resize';
import { applyShape } from '@tool/shared/pixels/shape';
import { cornersRgba } from './samples';

type Colour = readonly [number, number, number, number?];
function picture(width: number, height: number, colour: (x: number, y: number) => Colour): Pixels {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) data.set([...colour(x, y).slice(0, 3), colour(x, y)[3] ?? 255] as number[], (y * width + x) * 4);
  return { width, height, data };
}
const corners = (width = 40, height = 20): Pixels => ({ width, height, data: new Uint8ClampedArray(cornersRgba(width, height)) });
const at = ({ data, width }: Pixels, x: number, y: number) => [...data.subarray((y * width + x) * 4, (y * width + x) * 4 + 4)];
const unique = (width: number, height: number) => picture(width, height, (x, y) => [x, y, (x * 7 + y * 13) % 256]);
const nothing = () => {};
const render = (source: Pixels, edits: Partial<Edits>) => new Renderer(source, 1, nothing).render({ ...NO_EDITS, ...edits });

const SHAPES: Shape[] = [
  { type: 'crop', rect: { x: 5, y: 3, width: 20, height: 10 } },
  { type: 'turn', quarters: 1 },
  { type: 'turn', quarters: 2 },
  { type: 'turn', quarters: 3 },
  { type: 'flip', axis: 'horizontal' },
  { type: 'flip', axis: 'vertical' },
  { type: 'canvas', width: 60, height: 50, x: 10, y: 7, color: '#ffffff' },
];

describe('forma', () => {
  it.each(SHAPES)('$type $quarters $axis: cada ponto vai para onde a marca vai', (shape) => {
    const source = unique(40, 20);
    const out = applyShape(source, shape);
    expect({ width: out.width, height: out.height }).toEqual(sizeOf(source, [shape]));
    for (const [x, y] of [[6, 4], [20, 9], [23, 11]] as const) {
      const moved = movePoint({ x: x + 0.5, y: y + 0.5 }, shape, source);
      expect(at(out, moved.x - 0.5, moved.y - 0.5), `${x},${y}`).toEqual(at(source, x, y));
    }
  });

  it('girar quatro vezes e espelhar duas volta ao começo', () => {
    const source = unique(31, 17);
    let turned = source;
    for (let i = 0; i < 4; i++) turned = applyShape(turned, { type: 'turn', quarters: 1 });
    expect(turned.data).toEqual(source.data);
    for (const axis of ['horizontal', 'vertical'] as const) expect(applyShape(applyShape(source, { type: 'flip', axis }), { type: 'flip', axis }).data).toEqual(source.data);
  });

  it('girar para a direita põe o canto de cima à direita', () => {
    const turned = applyShape(corners(), { type: 'turn', quarters: 1 });
    expect([turned.width, turned.height]).toEqual([20, 40]);
    expect(at(turned, 19, 0)).toEqual([255, 0, 0, 255]);
    expect(at(turned, 0, 0)).toEqual([0, 0, 255, 255]);
  });

  it('um corte que passa da borda fica dentro da imagem', () => {
    const out = applyShape(corners(), { type: 'crop', rect: { x: 30, y: -5, width: 100, height: 9 } });
    expect([out.width, out.height]).toEqual([10, 9]);
  });

  it('endireitar não deixa cantos vazios e leva os pontos para o lugar certo', () => {
    const source = picture(200, 120, (x, y) => (Math.hypot(x - 140, y - 40) < 6 ? [255, 0, 0] : [0, 0, 80]));
    for (const angle of [-45, -12, 0.5, 7, 30]) {
      const shape: Shape = { type: 'straighten', angle };
      const out = applyShape(source, shape);
      expect({ width: out.width, height: out.height }).toEqual(sizeOf(source, [shape]));
      for (let i = 3; i < out.data.length; i += 4) if (out.data[i] !== 255) throw new Error(`transparente em ${i} com ${angle}`);
      const spot = movePoint({ x: 140.5, y: 40.5 }, shape, source);
      if (spot.x > 4 && spot.y > 4 && spot.x < out.width - 4 && spot.y < out.height - 4) expect(at(out, Math.floor(spot.x), Math.floor(spot.y))[0], String(angle)).toBeGreaterThan(200);
    }
  });

  it('redimensionar mantém uma cor lisa, a média e a transparência', () => {
    const flat = resize(picture(97, 61, () => [10, 200, 77]), 31, 140);
    for (let i = 0; i < flat.data.length; i += 4) expect([...flat.data.subarray(i, i + 4)]).toEqual([10, 200, 77, 255]);
    const lines = resize(picture(400, 400, (x) => (x % 2 ? [255, 255, 255] : [0, 0, 0])), 50, 50);
    expect(at(lines, 25, 25)[0]).toEqual(expect.closeTo(127.5, -0.7));
    // What is under a transparent point never shows.
    const half = resize(picture(64, 64, (x) => (x < 32 ? [255, 0, 0, 0] : [0, 0, 255, 255])), 16, 16);
    for (let x = 0; x < 16; x++) if (at(half, x, 8)[3]! > 8) expect(at(half, x, 8).slice(0, 3)).toEqual([0, 0, 255]);
  });
});

describe('ajustes', () => {
  it('zero não muda nada, e cada controle vai para o lado certo', () => {
    const grey = () => picture(8, 8, () => [100, 110, 120]);
    const after = (change: Partial<typeof NO_ADJUST>) => {
      const copy = grey();
      applyAdjust(copy, { ...NO_ADJUST, ...change });
      return at(copy, 4, 4);
    };
    expect(after({})).toEqual([100, 110, 120, 255]);
    expect(after({ brightness: 40 })[0]).toBeGreaterThan(110);
    expect(after({ brightness: -40 })[0]).toBeLessThan(90);
    expect(after({ contrast: 50 })[0]).toBeLessThan(100);
    expect(after({ contrast: -50 })[0]).toBeGreaterThan(100);
    const plain = after({ saturation: -100 });
    expect(Math.max(...plain.slice(0, 3)) - Math.min(...plain.slice(0, 3))).toBeLessThanOrEqual(1);
    const warm = after({ temperature: 60 });
    expect(warm[0]! > 100 && warm[2]! < 120).toBe(true);
    expect(after({ blur: 100, sharpness: 100 })).toEqual([100, 110, 120, 255]);
  });

  it('desfocar espalha a borda sem mudar a média, e a nitidez a acentua', () => {
    const edge = () => picture(200, 40, (x) => (x < 100 ? [60, 60, 60] : [180, 180, 180]));
    const soft = edge();
    applyAdjust(soft, { ...NO_ADJUST, blur: 60 });
    const values = Array.from({ length: 200 }, (_, x) => at(soft, x, 20)[0]!);
    expect(values[99]! > 100 && values[99]! < 125).toBe(true);
    expect(values.every((value, x) => !x || value >= values[x - 1]!)).toBe(true);
    expect(values.reduce((sum, value) => sum + value) / 200).toBeCloseTo(120, -0.3);
    const sharp = edge();
    applyAdjust(sharp, { ...NO_ADJUST, sharpness: 80 });
    expect(at(sharp, 99, 20)[0]).toBeLessThan(60);
    expect(at(sharp, 100, 20)[0]).toBeGreaterThan(180);
  });
});

describe('esconder', () => {
  const area = { x: 20, y: 10, width: 60, height: 12 };
  const writing = (letter: number) => picture(100, 40, (x, y) => (x >= 20 && x < 80 && y >= 10 && y < 22 && (x * letter + y * 3) % 5 < 2 ? [0, 0, 0] : [255, 255, 255]));

  it('cobrir não deixa nada, seja o que for que estava embaixo', () => {
    const mark: Mark = { id: 'a', type: 'hide', rect: area, mode: 'cover', color: '#102030' };
    const [one, two] = [3, 4].map((letter) => render(writing(letter), { marks: [mark], adjust: { ...NO_ADJUST, blur: 50, sharpness: 50, brightness: 30 } }));
    expect(one!.data).toEqual(two!.data);
    expect(at(one!, 50, 15)).toEqual([16, 32, 48, 255]);
  });

  it('borrar deixa no máximo oito pontos de cor no lado maior', () => {
    const mark: Mark = { id: 'a', type: 'hide', rect: area, mode: 'blur', color: '#000000' };
    // Two texts with the same amount of ink in each part of the area.
    const pattern = (shift: number) => picture(100, 40, (x, y) => ((x + shift * (y % 2)) % 2 ? [0, 0, 0] : [255, 255, 255]));
    const [one, two] = [pattern(0), pattern(1)].map((source) => {
      hide(source, [mark]);
      return source;
    });
    for (let y = 10; y < 22; y++) for (let x = 20; x < 80; x++) for (let i = 0; i < 3; i++) expect(Math.abs(at(one!, x, y)[i]! - at(two!, x, y)[i]!)).toBeLessThanOrEqual(25);
    // From one average to the next there is only a slope, never a letter.
    const line = Array.from({ length: 60 }, (_, x) => at(one!, 20 + x, 15)[0]!);
    const turns = line.slice(2).filter((_, x) => (line[x + 2]! - line[x + 1]!) * (line[x + 1]! - line[x]!) < 0).length;
    expect(turns).toBeLessThanOrEqual(8);
    expect(at(one!, 19, 15)).toEqual(at(pattern(0), 19, 15));
  });

  it.each([[1, 1], [2, 2], [5, 3], [8, 8], [8, 1], [11, 7], [30, 9]])('uma área pequena, de %i × %i, também é destruída', (width, height) => {
    const mark: Mark = { id: 'a', type: 'hide', rect: { x: 6, y: 6, width, height }, mode: 'blur', color: '#000000' };
    // Black and white, point by point, in the two possible ways.
    const [one, two] = [0, 1].map((shift) => {
      const source = picture(50, 30, (x, y) => ((x + y + shift) % 2 ? [255, 255, 255] : [0, 0, 0]));
      hide(source, [mark]);
      return source;
    });
    if (width * height === 1) return;
    // What one of them had is no longer to be told from the other.
    for (let y = 6; y < 6 + height; y++) for (let x = 6; x < 6 + width; x++) expect(Math.abs(at(one!, x, y)[0]! - at(two!, x, y)[0]!), `${x},${y}`).toBeLessThanOrEqual(90);
    const inside = Array.from({ length: height }, (_, y) => Array.from({ length: width }, (_, x) => at(one!, 6 + x, 6 + y)[0]!)).flat();
    expect(Math.max(...inside) - Math.min(...inside)).toBeLessThanOrEqual(60);
  });

  it('a cor de um ponto transparente também é destruída', () => {
    const source = picture(40, 40, (x) => [x * 6, 9, 200, 0]);
    hide(source, [{ id: 'a', type: 'hide', rect: { x: 0, y: 0, width: 40, height: 40 }, mode: 'blur', color: '#000000' }]);
    expect(source.data.every((value) => value === 0)).toBe(true);
  });

  it.each<Shape>([
    { type: 'straighten', angle: 11 },
    { type: 'turn', quarters: 1 },
    { type: 'resize', width: 47, height: 19 },
    { type: 'resize', width: 310, height: 140 },
    { type: 'flip', axis: 'horizontal' },
    { type: 'crop', rect: { x: 30, y: 12, width: 60, height: 20 } },
  ])('mudar a forma depois de esconder nunca descobre um pedaço: $type', (shape) => {
    // The secret is red and nothing else is.
    const source = picture(100, 40, (x, y) => (x >= 20 && x < 80 && y >= 10 && y < 22 ? [255, 0, 0] : [0, 60, 255]));
    const hidden: Edits = { ...NO_EDITS, marks: [{ id: 'a', type: 'hide', rect: area, mode: 'cover', color: '#000000' }] };
    const out = render(source, withShape(hidden, shape, source));
    for (let i = 0; i < out.data.length; i += 4) if (out.data[i]! > 0) throw new Error(`vermelho ${out.data[i]} em ${(i / 4) % out.width}, ${Math.floor(i / 4 / out.width)}`);
  });
});

describe('marcas e forma', () => {
  const marks: Mark[] = [
    { id: 'a', type: 'arrow', from: { x: 10, y: 5 }, to: { x: 30, y: 15 }, width: 2, color: '#ff0000' },
    { id: 'b', type: 'box', rect: { x: 0, y: 0, width: 4, height: 4 }, width: 2, color: '#ff0000' },
  ];

  it('cortar leva as marcas junto e tira as que ficaram de fora', () => {
    const { marks: left } = withShape({ ...NO_EDITS, marks }, { type: 'crop', rect: { x: 8, y: 2, width: 30, height: 18 } }, { width: 40, height: 20 });
    expect(left).toEqual([{ ...marks[0], from: { x: 2, y: 3 }, to: { x: 22, y: 13 } }]);
  });

  it('redimensionar muda também a espessura', () => {
    const { marks: [arrow] } = withShape({ ...NO_EDITS, marks }, { type: 'resize', width: 80, height: 40 }, { width: 40, height: 20 });
    expect(arrow).toMatchObject({ from: { x: 20, y: 10 }, to: { x: 60, y: 30 }, width: 4 });
  });

  it('girar uma área dá uma área do mesmo tamanho, deitada', () => {
    expect(moveRect({ x: 1, y: 2, width: 10, height: 4 }, (point) => movePoint(point, { type: 'turn', quarters: 1 }, { width: 40, height: 20 }))).toEqual({ x: 14, y: 1, width: 4, height: 10 });
  });
});

describe('endireitar de novo', () => {
  const size = { width: 400, height: 300 };
  const arrow: Mark = { id: 'a', type: 'arrow', from: { x: 100, y: 80 }, to: { x: 210, y: 150 }, width: 4, color: '#ff0000' };

  it('troca o ângulo anterior, e zero volta ao começo', () => {
    const start: Edits = { ...NO_EDITS, marks: [arrow] };
    const twice = withAngle(withAngle(start, 20, size), -7, size);
    expect(twice.shapes).toEqual([{ type: 'straighten', angle: -7 }]);
    const [mark] = twice.marks as [typeof arrow];
    const [direct] = withAngle(start, -7, size).marks as [typeof arrow];
    expect(mark.from.x).toBeCloseTo(direct.from.x, 6);
    expect(mark.to.y).toBeCloseTo(direct.to.y, 6);
    const back = withAngle(twice, 0, size);
    expect(back.shapes).toEqual([]);
    expect((back.marks[0] as typeof arrow).to.x).toBeCloseTo(210, 6);
  });

  it('uma área escondida continua escondida', () => {
    const secret = picture(400, 300, (x, y) => (x >= 150 && x < 250 && y >= 100 && y < 140 ? [255, 0, 0] : [0, 60, 255]));
    let edits: Edits = { ...NO_EDITS, marks: [{ id: 'a', type: 'hide', rect: { x: 150, y: 100, width: 100, height: 40 }, mode: 'cover', color: '#000000' }] };
    for (const angle of [15, -20, 3, 0]) {
      edits = withAngle(edits, angle, secret);
      const out = render(secret, edits);
      for (let i = 0; i < out.data.length; i += 4) if (out.data[i]! > 0) throw new Error(`vermelho com ${angle}`);
    }
  });
});

describe('desenho', () => {
  it('sem edições, os pontos são os da original, e ela nunca muda', () => {
    const source = unique(50, 30);
    const before = source.data.slice();
    const renderer = new Renderer(source, 1, (picture) => picture.data.fill(9, 0, 40));
    expect(renderer.render(NO_EDITS).data.subarray(40)).toEqual(before.subarray(40));
    renderer.render({ ...NO_EDITS, adjust: { ...NO_ADJUST, brightness: 50, blur: 30 }, marks: [{ id: 'a', type: 'hide', rect: { x: 0, y: 0, width: 9, height: 9 }, mode: 'cover', color: '#000000' }] });
    expect(source.data).toEqual(before);
  });

  it('o que foi guardado de um desenho não muda o seguinte', () => {
    const source = unique(60, 40);
    const steps: Edits[] = [
      NO_EDITS,
      { ...NO_EDITS, adjust: { ...NO_ADJUST, contrast: 40 } },
      withShape({ ...NO_EDITS, adjust: { ...NO_ADJUST, contrast: 40 } }, { type: 'turn', quarters: 1 }, source),
      { ...NO_EDITS, shapes: [{ type: 'turn', quarters: 1 }] },
      NO_EDITS,
    ];
    const kept = new Renderer(source, 1, nothing);
    for (const edits of steps) expect(kept.render(edits).data).toEqual(new Renderer(source, 1, nothing).render(edits).data);
  });

  it('a cópia menor mostra o mesmo que a completa', () => {
    const source = picture(2400, 1600, (x, y) => [128 + 100 * Math.sin(x / 90), 128 + 100 * Math.cos(y / 70), (x + y) / 16]);
    const small = smallerCopy(source)!;
    let edits: Edits = { ...NO_EDITS, adjust: { ...NO_ADJUST, blur: 40, brightness: 20 }, marks: [{ id: 'a', type: 'hide', rect: { x: 500, y: 300, width: 600, height: 300 }, mode: 'cover', color: '#00ff00' }] };
    for (const shape of [{ type: 'crop', rect: { x: 200, y: 100, width: 2000, height: 1400 } }, { type: 'turn', quarters: 3 }, { type: 'resize', width: 700, height: 1000 }] as Shape[]) edits = withShape(edits, shape, source);
    const full = render(source, edits);
    const live = new Renderer(small.picture, small.scale, nothing).render(edits);
    const place = ({ x, y }: Point, { width, height }: Pixels) => [Math.floor((x * width) / 700), Math.floor((y * height) / 1000)] as const;
    for (const point of [{ x: 100, y: 100 }, { x: 350, y: 500 }, { x: 600, y: 900 }, { x: 40, y: 700 }]) {
      const [a, b] = [at(full, ...place(point, full)), at(live, ...place(point, live))];
      a.forEach((value, index) => expect(Math.abs(value - b[index]!), JSON.stringify([point, a, b])).toBeLessThanOrEqual(6));
    }
  });

  it('uma foto de 12 megapixels fica pronta em poucos segundos', () => {
    const source = unique(4000, 3000);
    const times: Record<string, number> = {};
    const time = (name: string, run: () => void) => {
      const started = performance.now();
      run();
      times[name] = Math.round(performance.now() - started);
    };
    const adjust = { ...NO_ADJUST };
    time('cor', () => render(source, { adjust: { ...adjust, brightness: 10, saturation: 10 } }));
    time('desfoque', () => render(source, { adjust: { ...adjust, blur: 50 } }));
    time('nitidez', () => render(source, { adjust: { ...adjust, sharpness: 50 } }));
    time('endireitar', () => render(source, { shapes: [{ type: 'straighten', angle: 3 }] }));
    time('reduzir', () => render(source, { shapes: [{ type: 'resize', width: 1600, height: 1200 }] }));
    time('girar', () => render(source, { shapes: [{ type: 'turn', quarters: 1 }] }));
    console.log(JSON.stringify(times));
    for (const [name, taken] of Object.entries(times)) expect(taken, name).toBeLessThan(15_000);
  });
});
