import { describe, expect, it, vi } from 'vitest';
import { boxesOf, inkOf } from '../src/main/compare/ink';
import { nested } from '../src/main/compare/nested';
import type { Bitmap } from '../src/main/compare/picture';
import { compareWindow } from '../src/main/compare/window';
import { visible } from '../src/main/review';
import { findElement, findWindow, own } from '../src/main/windows/find';
import { windowLooks } from '../src/main/windows/looks';
import type { Element } from '../src/main/windows/schema';
import { box, image, page, text } from './looks';

vi.mock('electron', () => ({ nativeImage: {}, session: {}, BrowserWindow: class {}, screen: {} }));

type Color = [number, number, number];
const WHITE: Color = [255, 255, 255];
const GREY: Color = [243, 244, 247];
const LINE: Color = [217, 220, 228];
const DARK: Color = [28, 32, 41];

/** A sheet to paint rectangles on. `cut` takes that much of the corners away, as a curve does. */
function sheet(width: number, height: number, color: Color) {
  const data = new Uint8Array(width * height * 4).fill(255);
  const bitmap: Bitmap = { width, height, data };
  const paint = (x: number, y: number, wide: number, tall: number, fill: Color, radius = 0) => {
    for (let row = 0; row < tall; row += 1) {
      for (let column = 0; column < wide; column += 1) {
        const [across, down] = [Math.max(radius - column - 0.5, column + 0.5 - (wide - radius), 0), Math.max(radius - row - 0.5, row + 0.5 - (tall - radius), 0)];
        if (Math.hypot(across, down) <= radius || !across || !down) data.set(fill, ((y + row) * width + x + column) * 4);
      }
    }
  };
  paint(0, 0, width, height, color);
  return { bitmap, paint };
}
/** Something like a word: upright strokes with gaps between them. */
const word = (paint: ReturnType<typeof sheet>['paint'], x: number, y: number, letters: number, { height = 10, stroke = 1, color = DARK } = {}) => {
  for (let at = 0; at < letters; at += 1) {
    paint(x + at * 7, y, stroke, height, color);
    paint(x + at * 7 + 4, y, stroke, height, color);
    paint(x + at * 7, y + 4, 4, 1, color);
  }
};

describe('o que a imagem mostra', () => {
  it('mede as letras, a cor e as linhas', () => {
    const { bitmap, paint } = sheet(200, 80, WHITE);
    word(paint, 20, 10, 6, { stroke: 2 });
    word(paint, 20, 30, 3, { stroke: 2 });
    expect(inkOf(bitmap, { x: 0, y: 0, width: 200, height: 80 })).toMatchObject({ rect: { x: 20, y: 10, width: 41, height: 30 }, color: '#1C2029', background: '#FFFFFF', lines: 2 });
    expect(inkOf(bitmap, { x: 100, y: 0, width: 50, height: 50 })).toBeNull();
    expect(inkOf(bitmap, { x: 500, y: 500, width: 50, height: 50 })).toBeNull();
  });

  it('acha a cor de letras que o Windows suaviza uma cor de cada vez', () => {
    const { bitmap, paint } = sheet(60, 30, WHITE);
    for (let at = 0; at < 6; at += 1) {
      paint(10 + at * 6, 8, 1, 12, [28, 120, 200]);
      paint(11 + at * 6, 8, 1, 12, [120, 32, 90]);
      paint(12 + at * 6, 8, 1, 12, [220, 110, 41]);
    }
    expect(inkOf(bitmap, { x: 0, y: 0, width: 60, height: 30 })?.color).toBe('#1C2029');
  });

  it('acha as caixas, as bordas e os cantos', () => {
    const { bitmap, paint } = sheet(400, 300, GREY);
    // Bigger than what is left of the page.
    paint(20, 20, 360, 260, LINE, 8);
    paint(21, 21, 358, 258, WHITE, 7);
    paint(40, 40, 120, 32, [79, 70, 229]);
    word(paint, 60, 50, 8, { color: WHITE });
    const { boxes, background } = boxesOf(bitmap);
    expect(background).toBe('#F3F4F7');
    expect(boxes).toHaveLength(2);
    expect(boxes[0]).toMatchObject({ rect: { x: 20, y: 20, width: 360, height: 260 }, background: '#FFFFFF', borders: Array(4).fill('1px #D9DCE4') });
    expect(Math.abs(boxes[0]!.radius - 8)).toBeLessThanOrEqual(1);
    expect(boxes[1]).toMatchObject({ rect: { x: 40, y: 40, width: 120, height: 32 }, background: '#4F46E5', radius: 0, borders: ['0', '0', '0', '0'] });
  });

  it('não confunde letras e traços com caixas', () => {
    const { bitmap, paint } = sheet(300, 100, WHITE);
    word(paint, 10, 10, 30, { height: 20, stroke: 2 });
    paint(10, 60, 200, 1, LINE);
    expect(boxesOf(bitmap).boxes).toEqual([]);
  });
});

describe('uma janela contra o protótipo', () => {
  /** The same drawing for both sides, with what is changed on one of them. */
  const drawn = ({ fill = [79, 70, 229] as Color, y = 40, stroke = 1, line = true } = {}) => {
    const { bitmap, paint } = sheet(300, 200, GREY);
    paint(20, y, 260, 120, WHITE);
    word(paint, 40, y + 20, 10, { stroke });
    if (line) paint(40, y + 50, 200, 1, LINE);
    paint(40, y + 70, 24, 24, fill);
    paint(46, y + 80, 12, 4, WHITE);
    return bitmap;
  };
  const prototype = {
    bitmap: drawn(),
    looks: [
      page(300, 200, { box: { background: '#FFFFFF' } }),
      box([0, 0, 300, 200], { box: { background: '#F3F4F7' } }),
      box([20, 40, 260, 120], { parent: 1 }),
      text('Ana e filho', [40, 56, 90, 20], { parent: 2, font: { color: '#1C2029', fontSize: 14 } }),
      box([40, 90, 200, 1], { parent: 2, box: { background: '#D9DCE4' } }),
      image([40, 110, 24, 24], { parent: 2, name: 'Loja' }),
    ],
  };
  const element = (change: Partial<Element>): Element => ({ id: 0, parent: -1, layer: 0, kind: 'text', name: '', path: '', x: 0, y: 0, width: 300, height: 200, enabled: true, focusable: false, focused: false, hidden: false, secret: false, className: '', framework: 'WPF', role: '', value: '', writable: false, invoke: false, expand: -1, toggle: -1, selectable: false, selected: false, level: 0, ...change });
  const window = (bitmap: Bitmap, y = 40, name = 'Ana e filho') => ({ bitmap, looks: windowLooks([element({ kind: 'window', name: 'Loja' }), element({ id: 1, parent: 0, name, x: 40, y: y + 10, width: 200, height: 28 })], bitmap) });
  const said = (target: ReturnType<typeof window>) => compareWindow(prototype, target).differences.map(({ subject, text }) => `${subject}: ${text}`);

  it('não acusa o que o programa não conta e a imagem mostra', () => {
    expect(said(window(drawn()))).toEqual([]);
  });
  it('acusa o que mudou, e só isso', () => {
    expect(said(window(drawn({ line: false })))).toEqual(['Caixa de 200 × 1 perto de “Ana e filho”: Não está na aplicação']);
    expect(said(window(drawn({ y: 52 }), 52))).toEqual(['Caixa com “Ana e filho”: O espaço até o topo da página é de 52 px no lugar de 40 px']);
    expect(said(window(drawn({ stroke: 2 })))).toEqual(['Texto “Ana e filho”: As letras são mais grossas que as do protótipo, em 400 (normal)']);
    expect(said(window(drawn({ fill: [220, 38, 38] })))).toEqual([expect.stringMatching(/^Imagem “Loja”: O desenho é diferente em \d+% da área$/)]);
    expect(said(window(drawn(), 40, 'Ana e filha'))).toEqual(['Texto “Ana e filho”: Está escrito “Ana e filha”, e deveria ser “Ana e filho”']);
  });
  it('devolve os pares pelos lugares da lista que recebeu', () => {
    const { pairs } = compareWindow(prototype, window(drawn()));
    expect(pairs.has(1)).toBe(false);
    expect(pairs.has(3)).toBe(true);
  });

  it('o que está atrás de uma janela do programa não conta', () => {
    const { bitmap, paint } = sheet(300, 200, GREY);
    paint(20, 20, 200, 100, WHITE);
    word(paint, 30, 40, 6);
    const elements = [element({ kind: 'window' }), element({ id: 1, parent: 0, name: 'Atrás!', x: 28, y: 36, width: 60, height: 20 }), element({ id: 2, layer: 1, kind: 'window', x: 20, y: 20, width: 200, height: 100 }), element({ id: 3, parent: 2, layer: 1, name: 'Frente', x: 28, y: 36, width: 60, height: 20 })];
    expect(windowLooks(elements, bitmap).filter(({ kind }) => kind === 'text').map((look) => look.text)).toEqual(['Frente']);
  });

  it('o que não cabe na janela sai do protótipo', () => {
    const looks = visible([page(300, 900), box([0, 0, 300, 500]), text('Em cima', [0, 10, 50, 20], { parent: 1 }), box([0, 600, 300, 50]), text('Embaixo', [0, 610, 50, 20], { parent: 3 })], 200);
    expect(looks.map(({ parent, rect }) => [parent, rect.height])).toEqual([[-1, 200], [0, 200], [1, 20]]);
  });
  it('de uma página rolada, só o que aparece depois da rolagem', () => {
    const looks = visible([page(300, 900), box([0, 0, 300, 500]), text('Em cima', [0, 10, 50, 20], { parent: 1 }), box([0, 600, 300, 50]), text('Embaixo', [0, 610, 50, 20], { parent: 3 })], 200, 450);
    expect(looks.map(({ parent, rect }) => [parent, rect.y, rect.height])).toEqual([[-1, 0, 200], [0, 0, 50], [0, 150, 50], [2, 160, 20]]);
  });

  it('põe cada coisa na menor caixa em volta dela', () => {
    const { looks, places } = nested([page(300, 200), text('Título', [40, 50, 50, 10]), box([20, 40, 200, 100]), box([30, 45, 100, 40])]);
    expect(looks.map(({ kind, parent }) => [kind, parent])).toEqual([['page', -1], ['box', 0], ['box', 1], ['text', 2]]);
    expect(places).toEqual([0, 2, 3, 1]);
  });

  describe('achar de novo', () => {
    const buttons = [element({ kind: 'window', path: '' }), element({ id: 1, parent: 0, kind: 'titlebar' }), element({ id: 2, parent: 1, kind: 'button', name: 'Fechar', invoke: true, path: '/titlebar0/button0' }), element({ id: 3, parent: 0, kind: 'button', name: 'Fechar', invoke: true, path: '/button0', x: 10, width: 20 }), element({ id: 4, parent: 0, kind: 'button', name: 'Fechar', invoke: true, path: '/button1', x: 100, width: 20 }), element({ id: 5, parent: 0, kind: 'edit', path: '/edit0#Busca', writable: true })];
    const on = (change: object) => ({ role: 'button', name: 'Fechar', text: '', path: '', x: 0, y: 0, ...change });
    it('por nome, por caminho e por lugar, nunca na barra de título', () => {
      expect(own(buttons).map(({ id }) => id)).toEqual([0, 3, 4, 5]);
      expect(findElement(buttons, on({ x: 110, y: 100 }))).toMatchObject({ element: { id: 4 }, by: 'name' });
      expect(findElement(buttons, on({ path: '/button0', x: 110 }))).toMatchObject({ element: { id: 3 } });
      expect(findElement(buttons, on({ role: 'textbox', name: '', path: '/edit0#Busca' }))).toMatchObject({ element: { id: 5 }, by: 'path' });
      expect(findElement(buttons, on({ name: 'Sumiu' }))).toBeNull();
    });
    it('com uma janela aberta em cima, o botão é o dela', () => {
      const dialog = [...buttons, element({ id: 6, layer: 1, kind: 'window' }), element({ id: 7, parent: 6, layer: 1, kind: 'button', name: 'Fechar', invoke: true, path: '/button0' })];
      expect(findElement(dialog, on({ x: 10 }))?.element.id).toBe(7);
    });
    it('a janela do mesmo programa com o título mais parecido', () => {
      const open = [['C:\\a\\Loja.exe', 'Relatórios'], ['C:\\a\\loja.exe', 'Pedidos: março'], ['C:\\b\\Loja.exe', 'Pedidos: abril']].map(([program, title], at) => ({ window: at, program: program!, title: title!, process: at, width: 1, height: 1 }));
      expect(findWindow(open, 'C:\\a\\Loja.exe', 'Pedidos: abril')?.window).toBe(1);
      expect(findWindow(open, 'C:\\c\\Loja.exe', 'Pedidos: abril')).toBeNull();
      // Guessing could close, or show, the wrong one.
      expect(() => findWindow([...open, { ...open[1]!, window: 9 }], 'C:\\a\\Loja.exe', 'Pedidos: março')).toThrow('mais de uma janela');
    });
  });
});
