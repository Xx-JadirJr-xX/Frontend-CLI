import type { Look } from '@tool/shared/look';
import type { Finding, Property, Rect, Severity } from '@tool/shared/model';
import { isClear, sameColor, sameStyle } from './colors';
import { contents, match, normal, type Pairs } from './match';
import { isInside, px, roleName, subjectOf, weight } from './words';

/** Browsers place things at fractions of a pixel. Up to this, nobody sees it. */
const USUAL_NEAR = 1.5;
/** The most that usually separates two things in a list. */
const MARGIN = 40;
/** A space wider than this is what was left over, such as between a title and a button on the other side. */
const LEFT_OVER = 48;

export type Difference = Omit<Finding, 'isNew' | 'opinion'>;

const right = ({ x, width }: Rect) => x + width;
const bottom = ({ y, height }: Rect) => y + height;
const overlap = (from: number, to: number, otherFrom: number, otherTo: number) => Math.min(to, otherTo) - Math.max(from, otherFrom);

const AXES = {
  y: { start: ({ y }: Rect) => y, end: bottom, crossed: (a: Rect, b: Rect) => overlap(a.x, right(a), b.x, right(b)) > 1, size: 'height' },
  x: { start: ({ x }: Rect) => x, end: right, crossed: (a: Rect, b: Rect) => overlap(a.y, bottom(a), b.y, bottom(b)) > 1, size: 'width' },
} as const;
type Axis = keyof typeof AXES;

/** The border of a picture is a whole number of pixels, in a colour that may have been smoothed. */
function sameBorder(a: string, b: string): boolean {
  const [size = 0, color = '#00000000'] = a === '0' ? [] : [parseFloat(a), a.split(' ')[1]!];
  const [other = 0, painted = '#00000000'] = b === '0' ? [] : [parseFloat(b), b.split(' ')[1]!];
  return Math.abs(size - other) < 0.6 && (size === 0 || sameColor(color, painted, 12));
}

/** What comes right before something, above it or to its left, among what is in the same box. */
function before(looks: Look[], at: number, axis: Axis): number | null {
  const { start, end, crossed } = AXES[axis];
  const { rect, parent } = looks[at]!;
  let best: number | null = null;
  looks.forEach((other, index) => {
    if (index === at || other.parent !== parent || other.kind === 'page') return;
    if (end(other.rect) > start(rect) + 1 || !crossed(rect, other.rect)) return;
    if (best === null || end(other.rect) > end(looks[best]!.rect)) best = index;
  });
  return best;
}

export interface Precision {
  /** Up to how many pixels of difference nobody sees. */
  near: number;
  /** The application was measured in a picture, which does not tell everything. */
  fromPicture: boolean;
  /** Whether something found on only one side is on the other as well, though nobody told. */
  isThere?: (side: 'reference' | 'target', at: number, pairs: Pairs) => boolean;
}

/** Everything that differs between the prototype and the application, each cause told once. */
export function compareLooks(reference: Look[], target: Look[], { near: NEAR, fromPicture, isThere }: Precision = { near: USUAL_NEAR, fromPicture: false }): { differences: Difference[]; pairs: Pairs } {
  const pairs = match(reference, target);
  const found = new Set(pairs.values());
  const differences: Difference[] = [];
  const seen = new Map<string, number>();

  /** The same words can be on the screen more than once. */
  const keyOf = (look: Look, side: string, property: Property) => {
    const base = `${property}|${side}|${look.kind}|${look.role}|${normal(look.text || look.name).slice(0, 80)}`;
    const count = seen.get(base) ?? 0;
    seen.set(base, count + 1);
    return `${base}|${count}`;
  };
  const tell = (a: number | null, b: number | null, property: Property, severity: Severity, text: string, expected: string | null = null, actual: string | null = null) => {
    const look = a !== null ? reference[a]! : target[b!]!;
    differences.push({
      key: keyOf(look, a !== null ? 'r' : 't', property),
      property,
      severity,
      subject: a !== null ? subjectOf(reference, a) : subjectOf(target, b!),
      text,
      expected,
      actual,
      reference: a === null ? null : reference[a]!.rect,
      target: b === null ? null : target[b]!.rect,
    });
  };
  const instead = (expected: string, actual: string) => `${actual} no lugar de ${expected}`;

  // ---- What is only on one side

  const excused = {
    reference: new Set(isThere ? reference.flatMap((_, at) => (!pairs.has(at) && isThere('reference', at, pairs) ? [at] : [])) : []),
    target: new Set(isThere ? target.flatMap((_, at) => (!found.has(at) && isThere('target', at, pairs) ? [at] : [])) : []),
  };
  const isMissing = (at: number) => !pairs.has(at) && !excused.reference.has(at);
  const isExtra = (at: number) => !found.has(at) && !excused.target.has(at);
  const alone = (looks: Look[], isAlone: (at: number) => boolean, say: (at: number, holds: number) => void) => {
    const inside = contents(looks);
    looks.forEach((look, at) => {
      if (!isAlone(at)) return;
      // Told by what is around it, when that is missing as well.
      for (let parent = look.parent; parent > 0; parent = looks[parent]!.parent) if (isAlone(parent)) return;
      say(at, [...inside[at]!].filter(isAlone).length);
    });
  };
  const important = (look: Look, holds = 0): Severity => (look.kind === 'box' && look.role === 'generic' && !holds ? 'medium' : 'high');
  alone(reference, isMissing, (at, holds) => {
    const look = reference[at]!;
    const isOnlyBox = look.kind === 'box' && !holds && [...pairs.keys()].some((other) => other > at && isInside(reference, other, at));
    tell(at, null, 'missing', isOnlyBox ? 'medium' : important(look, holds), isOnlyBox ? 'O conteúdo está na aplicação, mas sem este fundo ou esta borda' : holds ? 'Não está na aplicação, nem o que há dentro' : 'Não está na aplicação');
  });
  alone(target, isExtra, (at, holds) => tell(null, at, 'extra', target[at]!.kind === 'box' && !holds ? 'low' : 'medium', 'Está na aplicação, mas não no protótipo'));

  // ---- How each one looks

  /** Whose size changes by itself, because of what is written or of the font. */
  const reworded = new Set<number>();
  for (const [a, b] of pairs) {
    const [look, other] = [reference[a]!, target[b]!];
    if (look.kind === 'text' || look.kind === 'field') {
      if (normal(look.text) !== normal(other.text)) {
        reworded.add(a);
        const isAction = ['button', 'link', 'heading', 'tab', 'menuitem'].includes(look.role);
        tell(a, b, 'text', isAction ? 'high' : 'medium', `Está escrito “${other.text || '(nada)'}”, e deveria ser “${look.text || '(nada)'}”`, look.text, other.text);
      } else if (look.text !== other.text) tell(a, b, 'text', 'low', `As maiúsculas são diferentes: “${other.text}” no lugar de “${look.text}”`, look.text, other.text);
    }
    if (look.font && other.font && (look.text || other.text)) {
      const [mine, theirs] = [look.font, other.font];
      if (!sameColor(mine.color, theirs.color)) tell(a, b, 'color', 'medium', `A cor do texto é ${instead(mine.color, theirs.color)}`, mine.color, theirs.color);
      if (Math.abs(mine.fontSize - theirs.fontSize) > 0.4) {
        reworded.add(a);
        tell(a, b, 'font-size', Math.abs(mine.fontSize - theirs.fontSize) >= 2 ? 'medium' : 'low', `A fonte tem ${instead(px(mine.fontSize), px(theirs.fontSize))}`, px(mine.fontSize), px(theirs.fontSize));
      }
      if (mine.fontWeight !== theirs.fontWeight) {
        reworded.add(a);
        tell(a, b, 'font-weight', Math.abs(mine.fontWeight - theirs.fontWeight) > 100 ? 'medium' : 'low', `O peso da fonte é ${instead(weight(mine.fontWeight), weight(theirs.fontWeight))}`, weight(mine.fontWeight), weight(theirs.fontWeight));
      }
      if (mine.fontFamily.toLowerCase() !== theirs.fontFamily.toLowerCase() && mine.fontFingerprint !== theirs.fontFingerprint) {
        reworded.add(a);
        tell(a, b, 'font-family', 'medium', `A fonte é ${instead(mine.fontFamily, theirs.fontFamily)}`, mine.fontFamily, theirs.fontFamily);
      }
      const style = ({ italic, decoration }: typeof mine) => [italic ? 'itálico' : '', decoration.includes('underline') ? 'sublinhado' : '', decoration.includes('line-through') ? 'riscado' : ''].filter(Boolean).join(' e ') || 'sem estilo';
      if (style(mine) !== style(theirs)) tell(a, b, 'font-style', 'low', `O texto está ${instead(style(mine), style(theirs))}`, style(mine), style(theirs));
      if (Math.abs(mine.letterSpacing - theirs.letterSpacing) > 0.2) {
        reworded.add(a);
        tell(a, b, 'letter-spacing', 'low', `O espaço entre as letras é de ${instead(px(mine.letterSpacing), px(theirs.letterSpacing))}`, px(mine.letterSpacing), px(theirs.letterSpacing));
      }
      if (look.lines > 1 && other.lines > 1 && mine.lineHeight !== null && theirs.lineHeight !== null && Math.abs(mine.lineHeight - theirs.lineHeight) > 1) {
        reworded.add(a);
        tell(a, b, 'line-height', 'low', `A altura da linha é de ${instead(px(mine.lineHeight), px(theirs.lineHeight))}`, px(mine.lineHeight), px(theirs.lineHeight));
      }
      if (look.lines !== other.lines && look.lines > 0 && other.lines > 0) {
        const lines = (count: number) => (count === 1 ? '1 linha' : `${count} linhas`);
        if (!reworded.has(a)) tell(a, b, 'wrap', 'medium', `O texto ocupa ${instead(lines(look.lines), lines(other.lines))}`, lines(look.lines), lines(other.lines));
        reworded.add(a);
      }
    }
    if (look.box && other.box) {
      const [mine, theirs] = [look.box, other.box];
      const fill = ({ background, picture }: typeof mine) => picture || (isClear(background) ? 'nenhum' : background);
      const isOther = mine.picture || theirs.picture ? !fromPicture && !sameStyle(fill(mine), fill(theirs)) : !sameColor(mine.background, theirs.background, fromPicture ? 8 : undefined);
      if (isOther) tell(a, b, 'background', look.kind === 'page' ? 'medium' : important(look) === 'high' ? 'high' : 'medium', `O fundo é ${instead(fill(mine), fill(theirs))}`, fill(mine), fill(theirs));
      const edges = ({ borders }: typeof mine) => (borders.every((side) => side === borders[0]) ? (borders[0] === '0' ? 'nenhuma' : borders[0]!) : ['em cima', 'à direita', 'embaixo', 'à esquerda'].flatMap((side, index) => (borders[index] === '0' ? [] : [`${borders[index]} ${side}`])).join(', '));
      if (!mine.borders.every((side, index) => (fromPicture ? sameBorder : sameStyle)(side, theirs.borders[index]!))) tell(a, b, 'border', 'medium', `A borda é ${instead(edges(mine), edges(theirs))}`, edges(mine), edges(theirs));
      const corners = ({ radius }: typeof mine) => (radius.every((corner) => Math.abs(corner - radius[0]!) < 0.5) ? px(radius[0]!) : radius.map(px).join(', '));
      // A pill goes on being a pill when its height changes.
      const isPill = ({ radius }: typeof mine, { width, height }: Rect) => radius.every((corner) => corner > 0 && corner >= Math.min(width, height) / 2 - 0.5);
      if (mine.radius.some((corner, index) => Math.abs(corner - theirs.radius[index]!) > (fromPicture ? 3 : 0.6)) && !(isPill(mine, look.rect) && isPill(theirs, other.rect))) tell(a, b, 'radius', 'low', `O arredondamento é de ${instead(corners(mine), corners(theirs))}`, corners(mine), corners(theirs));
      if (!fromPicture && !sameStyle(mine.shadow, theirs.shadow)) tell(a, b, 'shadow', 'low', mine.shadow && theirs.shadow ? 'A sombra é diferente' : mine.shadow ? 'Falta a sombra' : 'Tem uma sombra que não está no protótipo', mine.shadow || 'nenhuma', theirs.shadow || 'nenhuma');
      if (!fromPicture && !sameStyle(mine.outline, theirs.outline)) tell(a, b, 'outline', 'medium', `O contorno é ${instead(mine.outline || 'nenhum', theirs.outline || 'nenhum')}`, mine.outline || 'nenhum', theirs.outline || 'nenhum');
    }
    if (!fromPicture && Math.abs(look.opacity - other.opacity) > 0.04) {
      // Of a whole group, only the first one tells.
      const parent = reference[look.parent];
      const partner = pairs.has(look.parent) ? target[pairs.get(look.parent)!] : undefined;
      const inherited = parent && partner && Math.abs(parent.opacity - look.opacity) < 0.01 && Math.abs(partner.opacity - other.opacity) < 0.01;
      const share = (value: number) => `${Math.round(value * 100)}%`;
      if (!inherited) tell(a, b, 'opacity', 'low', `A opacidade é de ${instead(share(look.opacity), share(other.opacity))}`, share(look.opacity), share(other.opacity));
    }
    if (look.state !== other.state && look.kind !== 'text') tell(a, b, 'state', 'medium', `O estado é ${instead(look.state || 'comum', other.state || 'comum')}`, look.state || 'comum', other.state || 'comum');
    // The mark of the control itself, and not of everything inside of it.
    const [mine, theirs] = [roleName(look.role), roleName(other.role)];
    const isFirst = !(look.kind === 'text' && reference[look.parent]?.role === look.role);
    // Windows has no headings, and calls other things by other names.
    if (mine && !theirs && isFirst && !fromPicture) tell(a, b, 'role', 'low', `No protótipo é ${mine}, e na aplicação um elemento comum. Quem usa teclado ou leitor de tela não o reconhece`, mine, 'elemento comum');
  }

  const severityOf = (change: number): Severity => (Math.abs(change) > 16 ? 'high' : Math.abs(change) > 4 ? 'medium' : 'low');

  // ---- Space, measured between neighbours, so what is further down is not blamed for what is above

  /** How much the distances inside each box changed, by direction. */
  const moved: Record<Axis, Map<number, number>> = { x: new Map(), y: new Map() };
  /** Things in a column move together, and are told together. */
  const together = new Map<string, { first: Difference; count: number }>();
  for (const axis of ['y', 'x'] as const) {
    const { start, end, size } = AXES[axis];
    for (const [a, b] of pairs) {
      const [look, other] = [reference[a]!, target[b]!];
      if (look.kind === 'page') continue;
      const previous = before(reference, a, axis);
      const near = before(target, b, axis);
      // What is missing or left over in between already tells why.
      if ((previous !== null && isMissing(previous)) || (near !== null && isExtra(near))) continue;
      const edge = previous === null;
      const from = edge ? look.parent : previous;
      const to = pairs.get(from);
      if (to === undefined) continue;
      const [around, partner] = [reference[from]!.rect, target[to]!.rect];
      const gap = start(look.rect) - (edge ? start(around) : end(around));
      const actual = start(other.rect) - (edge ? start(partner) : end(partner));
      const change = actual - gap;
      if (Math.abs(change) <= NEAR) continue;
      // Letters of another size have other margins around them.
      const margin = Math.max(...[a, from].filter((at) => reworded.has(at)).map((at) => Math.abs((reference[at]!.font?.fontSize ?? 0) - (target[pairs.get(at)!]!.font?.fontSize ?? 0)) * 1.5 + 1), 0);
      if (axis === 'y' && Math.abs(change) <= margin) continue;
      const inside = pairs.get(look.parent);
      // What was left over depends on the other side, so that is where it is measured from.
      const isLeftOver = axis === 'x' && !edge && gap > LEFT_OVER && inside !== undefined;
      if (isLeftOver) {
        const [ending, actualEnding] = [end(reference[look.parent]!.rect) - end(look.rect), end(target[inside]!.rect) - end(other.rect)];
        if (Math.abs(actualEnding - ending) <= NEAR) continue;
        if (ending < gap) {
          const difference = actualEnding - ending;
          const where = reference[look.parent]!.kind === 'page' ? 'a direita da página' : `a direita de ${subjectOf(reference, look.parent)}`;
          tell(a, b, 'space-right', severityOf(difference), `O espaço até ${where} é de ${instead(px(ending), px(actualEnding))}`, px(ending), px(actualEnding));
          continue;
        }
      }
      if (inside !== undefined && Math.abs(reference[look.parent]!.rect[size] - target[inside]!.rect[size]) <= NEAR) {
        const [outer, wrapper] = [reference[look.parent]!.rect, target[inside]!.rect];
        const centre = (start(look.rect) + end(look.rect) - start(outer) - end(outer)) / 2 - (start(other.rect) + end(other.rect) - start(wrapper) - end(wrapper)) / 2;
        const ending = end(outer) - end(look.rect) - (end(wrapper) - end(other.rect));
        const resized = Math.abs(look.rect[size] - other.rect[size]) > NEAR || (!edge && Math.abs(around[size] - partner[size]) > NEAR);
        // Kept in the middle or against the other side, and only its size or its neighbour's changed.
        if (resized && (Math.abs(centre) <= NEAR || (axis === 'x' && Math.abs(ending) <= NEAR))) continue;
      }
      moved[axis].set(look.parent, (moved[axis].get(look.parent) ?? 0) + change);
      const where = edge ? (reference[from]!.kind === 'page' ? (axis === 'y' ? 'o topo da página' : 'a esquerda da página') : `${axis === 'y' ? 'o topo' : 'a esquerda'} de ${subjectOf(reference, from)}`) : subjectOf(reference, from);
      const column = `${axis}|${from}|${Math.round(change)}`;
      const known = edge ? together.get(column) : undefined;
      if (known) {
        known.count += 1;
        continue;
      }
      tell(a, b, axis === 'y' ? 'space-above' : 'space-left', severityOf(change), `O espaço até ${where} é de ${instead(px(gap), px(actual))}`, px(gap), px(actual));
      if (edge) together.set(column, { first: differences.at(-1)!, count: 0 });
    }
  }
  for (const { first, count } of together.values()) if (count) first.text += count === 1 ? '. Mais 1 elemento foi junto' : `. Mais ${count} elementos foram juntos`;

  // ---- Size, from the outside in

  const parentsFirst = [...pairs].sort(([a], [b]) => a - b);
  for (const axis of ['x', 'y'] as const) {
    const { size } = AXES[axis];
    const changeOf = (a: number) => target[pairs.get(a)!]!.rect[size] - reference[a]!.rect[size];
    for (const [a, b] of parentsFirst) {
      const look = reference[a]!;
      if (look.kind === 'text' || (look.kind === 'page' && axis === 'x')) continue;
      const change = changeOf(a);
      if (Math.abs(change) <= NEAR) continue;
      // Goes along with the box it is in.
      if (look.parent > 0 && pairs.has(look.parent) && Math.abs(changeOf(look.parent) - change) <= NEAR) continue;
      if (Math.abs((moved[axis].get(a) ?? 0) - change) <= NEAR) continue;
      // What is told about its content accounts for this much. Beyond that, it is a difference of its own.
      const partner = pairs.get(a)!;
      let explained = 0;
      reference.forEach((inner, at) => {
        if (at <= a || !isInside(reference, at, a)) return;
        if (isMissing(at)) explained += inner.rect[size] + MARGIN;
        else if (reworded.has(at)) explained += Math.abs(changeOf(at)) * 1.5 + 4;
        explained += Math.abs(moved[axis].get(at) ?? 0);
      });
      target.forEach((inner, at) => {
        if (at > partner && isExtra(at) && isInside(target, at, partner)) explained += inner.rect[size] + MARGIN;
      });
      if (explained && Math.abs(Math.abs(change) - Math.abs(moved[axis].get(a) ?? 0)) <= explained + NEAR) continue;
      if (look.kind === 'field' && reworded.has(a) && axis === 'y') continue;
      const [expected, actual] = [px(look.rect[size]), px(target[b]!.rect[size])];
      tell(a, b, size, Math.abs(change) > 16 ? 'medium' : 'low', `A ${size === 'width' ? 'largura' : 'altura'} é de ${instead(expected, actual)}`, expected, actual);
    }
  }
  return { differences, pairs };
}
