import type { Look } from '@tool/shared/look';
import type { Rect } from '@tool/shared/model';

export const holds = (outer: Rect, inner: Rect, margin = 1) => inner.x >= outer.x - margin && inner.y >= outer.y - margin && inner.x + inner.width <= outer.x + outer.width + margin && inner.y + inner.height <= outer.y + outer.height + margin;
const areaOf = ({ width, height }: Rect) => width * height;

/**
 * Puts each thing after the smallest box around it, in the order people read. The first one is the
 * page. `places` tells where each one was in the list that was given.
 */
export function nested(looks: Look[]): { looks: Look[]; places: number[] } {
  const boxes = looks.flatMap(({ kind }, at) => (kind === 'box' ? [at] : [])).sort((a, b) => areaOf(looks[a]!.rect) - areaOf(looks[b]!.rect) || b - a);
  const inside = new Map<number, number[]>();
  for (let at = 1; at < looks.length; at += 1) {
    const { rect } = looks[at]!;
    const around = boxes.find((box) => box !== at && holds(looks[box]!.rect, rect) && (areaOf(looks[box]!.rect) > areaOf(rect) || (areaOf(looks[box]!.rect) === areaOf(rect) && box < at))) ?? 0;
    inside.set(around, [...(inside.get(around) ?? []), at]);
  }
  const ordered: Look[] = [];
  const places: number[] = [];
  const place = (at: number, parent: number) => {
    const here = ordered.length;
    ordered.push({ ...looks[at]!, parent });
    places.push(at);
    for (const next of (inside.get(at) ?? []).sort((a, b) => (Math.abs(looks[a]!.rect.y - looks[b]!.rect.y) > 4 ? looks[a]!.rect.y - looks[b]!.rect.y : looks[a]!.rect.x - looks[b]!.rect.x))) place(next, here);
  };
  if (looks.length) place(0, -1);
  return { looks: ordered, places };
}
