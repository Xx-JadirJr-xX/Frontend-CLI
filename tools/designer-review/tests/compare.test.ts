import { describe, expect, it } from 'vitest';
import { sameColor, sameStyle } from '../src/main/compare/colors';
import { compareLooks } from '../src/main/compare/differences';
import { textLikeness } from '../src/main/compare/match';
import { comparePictures, crop, type Bitmap } from '../src/main/compare/picture';
import type { Look } from '../src/shared/look';
import { box, field, image, page, text } from './looks';

/** What was found, in a form that is short to write. */
const told = (reference: Look[], target: Look[]) => compareLooks(reference, target).differences.map(({ property, subject, expected, actual }) => [property, subject, expected, actual].filter((part) => part !== null).join(' | '));

/** A title, a field and a button inside a card. `down` moves what comes after the title. */
const card = ({ down = 0, button = {}, label = {} }: { down?: number; button?: Parameters<typeof box>[1]; label?: Parameters<typeof text>[2] } = {}) => [
  page(),
  box([100, 100, 400, 260 + down], { box: { radius: [8, 8, 8, 8] } }),
  text('Entrar', [124, 124, 70, 28], { parent: 1, role: 'heading', font: { fontSize: 24, fontWeight: 700 } }),
  field([124, 176 + down, 352, 40], { parent: 1, name: 'Nome' }),
  box([124, 240 + down, 100, 40], { parent: 1, role: 'button', name: 'Salvar', ...button, box: { background: '#4F46E5', radius: [6, 6, 6, 6], ...button.box } }),
  text('Salvar', [150, 250 + down, 48, 21], { parent: 4, role: 'button', name: 'Salvar', ...label, font: { color: '#FFFFFF', ...label.font } }),
];

describe('elementos', () => {
  it('nada a dizer sobre duas telas iguais', () => {
    expect(told(card(), card())).toEqual([]);
  });

  it('mede cor, fonte e fundo', () => {
    const other = card({ button: { box: { background: '#4353C4' } }, label: { rect: { x: 153, y: 251, width: 42, height: 19 }, font: { fontSize: 14, fontWeight: 600 } } });
    expect(told(card(), other)).toEqual([
      'font-size | Botão “Salvar” | 16 px | 14 px',
      'font-weight | Botão “Salvar” | 400 (normal) | 600 (seminegrito)',
      'background | Botão “Salvar” | #4F46E5 | #4353C4',
    ]);
  });

  it('aponta só o espaço que mudou, e não o que veio depois', () => {
    expect(told(card(), card({ down: 8 }))).toEqual(['space-above | Campo “Nome” | 24 px | 32 px']);
  });

  it('o que falta é dito uma vez, com o que havia dentro', () => {
    const [root, around, title, name] = card();
    const without = [root!, { ...around!, rect: { ...around!.rect, height: 196 } }, title!, name!];
    expect(told(card(), without)).toEqual(['missing | Botão “Salvar”']);
    expect(told(without, card())).toEqual(['extra | Botão “Salvar”']);
  });

  it('um elemento a menos no meio não muda o espaço dos vizinhos', () => {
    const rows = (names: string[]) => [page(), ...names.map((name, index) => text(name, [100, 100 + index * 40, 80, 21]))];
    expect(told(rows(['Início', 'Pedidos', 'Clientes', 'Ajuda']), rows(['Início', 'Clientes', 'Ajuda']))).toEqual(['missing | Texto “Pedidos”']);
  });

  it('liga o que foi reescrito pelo lugar', () => {
    const other = card({ button: { name: 'Gravar' }, label: { text: 'Gravar', name: 'Gravar' } });
    expect(told(card(), other)).toEqual(['text | Botão “Salvar” | Salvar | Gravar']);
  });

  it('ícone que falta, com o que está perto dele', () => {
    const withIcon = [page(), image([20, 20, 24, 24]), text('Minha loja', [56, 21, 90, 21])];
    expect(told(withIcon, [page(), text('Minha loja', [20, 21, 90, 21])])).toEqual(['missing | Imagem de 24 × 24 perto de “Minha loja”']);
  });

  it('textos repetidos são ligados em ordem', () => {
    const rows = (count: number) => [page(), ...Array.from({ length: count }, (_, index) => [text(`Pedido ${index}`, [100, 100 + index * 50, 80, 21]), text('Editar', [500, 100 + index * 50, 48, 21], { role: 'link' })]).flat()];
    expect(told(rows(4), rows(4))).toEqual([]);
    expect(told(rows(4), rows(3))).toEqual(['missing | Texto “Pedido 3”', 'missing | Link “Editar”']);
  });

  it('chaves sem texto não se perdem quando o que está perto delas mudou de lugar', () => {
    const settings = (footer: number, last: Parameters<typeof box>[1] = {}) => [
      page(),
      ...['Wi-Fi', 'Notificações'].flatMap((name, index) => [text(name, [72, 300 + index * 72, 120, 21]), box([700, 298 + index * 72, 44, 24], { role: 'switch', name, box: { background: '#E50914' }, ...(index && last) })]),
      box([footer, 450, 120, 40], { role: 'button', name: 'Cancelar', box: { background: '#333333' } }),
      text('Cancelar', [footer + 32, 460, 56, 21], { parent: 5, role: 'button', name: 'Cancelar' }),
    ];
    const moved = 'space-left | Botão “Cancelar” | 640 px | 48 px';
    expect(told(settings(640), settings(48))).toEqual([moved]);
    // One that is no longer a switch is still found, by its place.
    expect(told(settings(640), settings(48, { role: 'generic', name: '' }))).toEqual(['role | Chave “Notificações” | chave | elemento comum', moved]);
  });

  it('um botão que cresce no centro não muda de lugar', () => {
    const centred = (width: number) => [page(), box([(1280 - width) / 2, 300, width, 40], { role: 'button', name: 'Ir' }), text('Ir', [634, 310, 12, 21], { parent: 1, role: 'button' })];
    expect(told(centred(100), centred(140)).filter((line) => line.startsWith('space-left | Botão “Ir” | 590'))).toEqual([]);
    expect(told(centred(100), centred(140))).toContain('width | Botão “Ir” | 100 px | 140 px');
  });

  it('uma coluna mais estreita é uma causa só', () => {
    const column = (left: number) => [
      page(),
      text('Pedidos', [left, 40, 100, 37], { role: 'heading' }),
      text('Novo', [1280 - left - 40, 48, 40, 21]),
      box([left, 100, 1280 - left * 2, 60]),
      text('Ana', [left + 16, 120, 28, 21], { parent: 3 }),
      text('R$ 1', [1280 - left - 46, 120, 30, 21], { parent: 3 }),
      text('Total', [left, 180, 40, 21]),
    ];
    expect(told(column(160), column(192))).toEqual([
      'space-left | Título “Pedidos” | 160 px | 192 px',
      'space-right | Texto “Novo” | 160 px | 192 px',
      'width | Caixa com “Ana” | 960 px | 896 px',
    ]);
  });

  it('a borda, os cantos e a sombra', () => {
    const plain = [page(), box([10, 10, 200, 100], { box: { borders: ['1px #D9DCE4', '1px #D9DCE4', '1px #D9DCE4', '1px #D9DCE4'], radius: [8, 8, 8, 8], shadow: '#00000033 0px 8px 24px 0px' } })];
    const other = [page(), box([10, 10, 200, 100], { box: { borders: ['0', '0', '2px #D9DCE4', '0'], radius: [4, 4, 4, 4] } })];
    expect(told(plain, other).map((line) => line.replace(/ Caixa[^|]*\|/, ''))).toEqual(['border | 1px #D9DCE4 | 2px #D9DCE4 embaixo', 'radius | 8 px | 4 px', 'shadow | #00000033 0px 8px 24px 0px | nenhuma']);
  });

  it('a mesma fonte com outro nome não é diferença', () => {
    const named = (fontFamily: string, fontFingerprint: number) => [page(), text('Oi', [10, 10, 20, 21], { font: { fontFamily, fontFingerprint } })];
    expect(told(named('system-ui', 700), named('Segoe UI', 700))).toEqual([]);
    expect(told(named('Inter', 690), named('Arial', 710))).toEqual(['font-family | Texto “Oi” | Inter | Arial']);
  });

  it('um botão que virou um elemento comum', () => {
    const other = card({ button: { role: 'generic', name: '' }, label: { role: 'generic', name: '' } });
    expect(told(card(), other)).toEqual(['role | Botão “Salvar” | botão | elemento comum']);
  });

  it('o mesmo achado tem a mesma chave na próxima vez, e chaves nunca se repetem', () => {
    const keys = (down: number) => compareLooks(card(), card({ down })).differences.map(({ key }) => key);
    expect(keys(8)).toEqual(keys(10));
    const rows = [page(), ...Array.from({ length: 5 }, (_, index) => text('Editar', [500, 100 + index * 50, 48, 21]))];
    const all = compareLooks(rows, [page()]).differences.map(({ key }) => key);
    expect(new Set(all).size).toBe(5);
  });

  it('aguenta páginas grandes', () => {
    const big = [page(1280, 40_000), ...Array.from({ length: 1200 }, (_, index) => [box([100, index * 30, 600, 28]), text(`Linha ${index}`, [110, index * 30 + 4, 80, 21], { parent: index * 2 + 1 })]).flat()];
    const started = Date.now();
    expect(told(big, big)).toEqual([]);
    expect(Date.now() - started).toBeLessThan(10_000);
  });
});

it('cores e estilos', () => {
  expect([sameColor('#4F46E5', '#4F47E6'), sameColor('#4F46E5', '#4353C4'), sameColor('#00000000', '#FFFFFF00'), sameColor('#FFFFFF', '#FFFFFF80')]).toEqual([true, false, true, false]);
  expect([sameStyle('#00000033 0px 8px', '#00000034 0px 8px'), sameStyle('#00000033 0px 8px', '#00000033 0px 4px')]).toEqual([true, false]);
  expect([textLikeness('Salvar', 'salvar'), textLikeness('Novo pedido', 'Novos pedidos') > 0.7, textLikeness('Salvar', 'Conta')]).toEqual([1, true, 0]);
});

describe('imagem', () => {
  const sheet = (width: number, height: number, paint: (x: number, y: number) => number[] = () => [255, 255, 255, 255]): Bitmap => {
    const data = new Uint8Array(width * height * 4);
    for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) data.set(paint(x, y), (y * width + x) * 4);
    return { width, height, data };
  };
  const square = (left: number, top: number, side: number) => (x: number, y: number) => (x >= left && x < left + side && y >= top && y < top + side ? [200, 30, 30, 255] : [255, 255, 255, 255]);

  it('acha onde mudou, e deixa de fora o que foi ignorado', () => {
    const { share, regions } = comparePictures(sheet(200, 100), sheet(200, 100, square(40, 40, 16)));
    expect(share).toBeCloseTo(256 / 20_000, 5);
    expect(regions).toEqual([{ rect: { x: 40, y: 40, width: 16, height: 16 }, share: 1 }]);
    expect(comparePictures(sheet(200, 100), sheet(200, 100, square(40, 40, 16)), [{ x: 30, y: 30, width: 40, height: 40 }]).regions).toEqual([]);
    expect(comparePictures(sheet(200, 100), sheet(200, 100)).share).toBe(0);
  });

  it('compara alturas diferentes', () => {
    const { image: drawn, share, regions } = comparePictures(sheet(100, 80), sheet(100, 120));
    expect([drawn.width, drawn.height]).toEqual([100, 120]);
    // The end of the taller one counts, but it is the height of the page that tells about it.
    expect(share).toBeCloseTo(1 / 3, 5);
    expect(regions).toEqual([]);
    expect(told([page(1280, 800)], [page(1280, 900)])).toEqual(['height | Página | 800 px | 900 px']);
  });

  it('recorta sem sair da imagem', () => {
    const piece = crop(sheet(50, 50, square(40, 40, 10)), { x: 40, y: 40, width: 30, height: 30 });
    expect([piece.width, piece.height, ...piece.data.subarray(0, 4)]).toEqual([10, 10, 200, 30, 30, 255]);
  });
});
