import { describe, expect, it } from 'vitest';
import { NO_ADJUST, NO_EDITS, type Edits } from '@tool/shared/edits';
import { formatBytes, formatChange } from '@tool/renderer/common/format';
import { latestOnly } from '@tool/renderer/common/latest';
import { largestWith, withRatio } from '@tool/renderer/editor/crop';
import { canRedo, canUndo, present, record, redo, startHistory, undo } from '@tool/renderer/editor/history';

const blurred = (blur: number): Edits => ({ ...NO_EDITS, adjust: { ...NO_ADJUST, blur } });

describe('desfazer', () => {
  it('vai e volta, e uma mudança nova descarta o que tinha sido desfeito', () => {
    let history = startHistory(NO_EDITS);
    for (const blur of [1, 2, 3]) history = record(history, blurred(blur));
    history = undo(undo(history));
    expect(present(history)).toEqual(blurred(1));
    expect(present(redo(history))).toEqual(blurred(2));
    history = record(history, blurred(9));
    expect([canRedo(history), present(undo(history))]).toEqual([false, blurred(1)]);
    expect(canUndo(undo(undo(undo(history))))).toBe(false);
  });

  it('o mesmo valor não é um passo, e um grupo é um passo só', () => {
    let history = record(startHistory(NO_EDITS), { ...NO_EDITS, adjust: { ...NO_ADJUST } });
    expect(canUndo(history)).toBe(false);
    for (const blur of [1, 2, 3]) history = record(history, blurred(blur), 'texto');
    expect(present(undo(history))).toEqual(NO_EDITS);
    // After undoing, the same group is another step.
    history = record(redo(undo(history)), blurred(4), 'texto');
    expect(present(undo(history))).toEqual(blurred(3));
  });

  it('guarda só os últimos mil passos', () => {
    let history = startHistory(NO_EDITS);
    for (let blur = 1; blur <= 1200; blur++) history = record(history, blurred(blur));
    expect(history.steps.length).toBeLessThanOrEqual(1001);
    expect(present(history)).toEqual(blurred(1200));
  });
});

describe('cortar em proporção', () => {
  const size = { width: 1000, height: 600 };
  it.each([
    [{ x: 100, y: 100, width: 500, height: 100 }, { x: 1, y: 1 }],
    [{ x: 700, y: 400, width: 300, height: 200 }, { x: 1, y: 1 }],
    [{ x: 0, y: 0, width: 300, height: 500 }, { x: 0, y: 0 }],
    [{ x: 200, y: 200, width: 400, height: 50 }, { x: 1, y: 0.5 }],
    [{ x: 200, y: 200, width: 50, height: 390 }, { x: 0.5, y: 1 }],
  ])('%j por %j continua dentro e na proporção', (rect, dragged) => {
    for (const ratio of [1, 16 / 9, 9 / 16]) {
      const out = withRatio(rect, dragged, ratio, size);
      expect(out.width / out.height).toBeCloseTo(ratio, 6);
      expect(out.x).toBeGreaterThanOrEqual(-1e-6);
      expect(out.y).toBeGreaterThanOrEqual(-1e-6);
      expect(out.x + out.width).toBeLessThanOrEqual(size.width + 1e-6);
      expect(out.y + out.height).toBeLessThanOrEqual(size.height + 1e-6);
    }
  });

  it('a maior área fica no meio', () => {
    expect(largestWith(1, size)).toEqual({ x: 200, y: 0, width: 600, height: 600 });
    expect(largestWith(2, { width: 100, height: 100 })).toEqual({ x: 0, y: 25, width: 100, height: 50 });
  });
});

it('só o último pedido espera, e quem parou não recebe mais nada', async () => {
  const ran: number[] = [];
  const done: [number, boolean][] = [];
  const queue = latestOnly<number, number>(
    async (value) => {
      ran.push(value);
      await new Promise((resolve) => setTimeout(resolve, 5));
      return value;
    },
    (value, _, more) => done.push([value, more]),
    () => {},
  );
  for (const value of [1, 2, 3, 4]) queue.ask(value);
  await new Promise((resolve) => setTimeout(resolve, 30));
  expect([ran, done]).toEqual([[1, 4], [[1, true], [4, false]]]);
  queue.ask(5);
  queue.stop();
  await new Promise((resolve) => setTimeout(resolve, 15));
  expect(done).toHaveLength(2);
});

it('tamanhos em português', () => {
  expect([900, 12_345, 2_340_000].map(formatBytes)).toEqual(['900 bytes', '12 KB', '2,3 MB']);
  expect([[100, 15], [100, 112], [100, 100]].map(([a, b]) => formatChange(a!, b!))).toEqual(['85% menor', '12% maior', 'mesmo tamanho']);
});
