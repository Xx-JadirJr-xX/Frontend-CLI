import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { nativeImage } from 'electron';
import type { Look } from '@tool/shared/look';
import { isSerious } from '@tool/shared/risk';
import type { Board, Finding, Locator, Project, Rect, Run, Screen, ScreenResult, Step } from '@tool/shared/model';
import { describeStep, inSentence } from '@tool/shared/steps';
import { toBitmap, toPng } from './bitmap';
import type { Capture } from './browser/page';
import { compareLooks, type Difference } from './compare/differences';
import { normal, type Pairs } from './compare/match';
import { comparePictures, crop, meets, type Bitmap } from './compare/picture';
import { compareWindow } from './compare/window';
import { subjectOf } from './compare/words';
import type { ReferenceView } from './reference/view';
import type { Target } from './target';

/** Beyond this the list stops helping. */
const MAX_REGIONS = 30;
const MAX_LINKS = 20;
/** Share of the pixels of an image that may differ before it counts as another image. */
const PICTURE_CHANGE = 0.03;

export interface ReviewTools {
  view: ReferenceView;
  openTarget: (screen: Screen, visible: boolean) => Promise<Target>;
  /** Waits for the user to do in the window what only the user can. */
  waitForUser: (text: string) => Promise<void>;
  onWork: (text: string) => void;
  signal: AbortSignal;
}

const bitmapOf = (png: Buffer) => toBitmap(nativeImage.createFromBuffer(png));

/** Goes through the steps. Returns what is worth telling about how they went. */
export async function follow(target: Pick<Target, 'act'>, steps: Step[], waitForUser: ReviewTools['waitForUser']): Promise<string[]> {
  const notes: string[] = [];
  for (const [index, step] of steps.entries()) {
    try {
      if (step.do === 'type' && step.secret) {
        await target.act({ do: 'click', on: step.on });
        await waitForUser(`Digite em “${step.on.name || 'campo de senha'}” na janela da aplicação e continue.`);
        continue;
      }
      const by = await target.act(step);
      if (by === 'path' || by === 'place') notes.push(`Passo ${index + 1}, ${inSentence(step)}: o elemento mudou de nome, e foi achado pelo lugar.`);
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') throw error;
      throw new Error(`Passo ${index + 1} (${describeStep(step)}): ${error instanceof Error ? error.message : String(error)}`, { cause: error });
    }
  }
  return notes;
}

const covers = (area: Rect, { x, y, width, height }: Rect) => {
  const shared = Math.max(0, Math.min(area.x + area.width, x + width) - Math.max(area.x, x)) * Math.max(0, Math.min(area.y + area.height, y + height) - Math.max(area.y, y));
  return shared >= width * height * 0.5;
};

/** What the two captures say, put together. `isWindow` when the application is a program, which is measured in the picture. Exported for the tests. */
export function compareCaptures(reference: { looks: Look[]; bitmap: Bitmap }, target: { looks: Look[]; bitmap: Bitmap }, ignored: Rect[], isWindow = false) {
  // An image has no elements to measure.
  const hasLooks = reference.looks.length > 0;
  const { differences, pairs }: { differences: Difference[]; pairs: Pairs } = hasLooks ? (isWindow ? compareWindow(reference, target) : compareLooks(reference.looks, target.looks)) : { differences: [], pairs: new Map() };
  const letters = [...pairs.keys()].map((a) => reference.looks[a]!).filter(({ kind }) => kind === 'text').map(({ rect }) => rect);
  const picture = comparePictures(reference.bitmap, target.bitmap, ignored, letters);
  const seen = new Map<string, number>();
  const visual = (property: 'image' | 'visual', subject: string, text: string, at: Rect, there: Rect, severity: Finding['severity'], base: string) => {
    const count = seen.get(base) ?? 0;
    seen.set(base, count + 1);
    differences.push({ key: `${property}|r|${base}|${count}`, property, subject, text, expected: null, actual: null, severity, reference: at, target: there });
  };

  for (const [a, b] of pairs) {
    const [look, other] = [reference.looks[a]!, target.looks[b]!];
    if (look.kind !== 'image' || Math.abs(look.rect.width - other.rect.width) > 1.5 || Math.abs(look.rect.height - other.rect.height) > 1.5) continue;
    const size = { width: Math.min(look.rect.width, other.rect.width), height: Math.min(look.rect.height, other.rect.height) };
    const { share } = comparePictures(crop(reference.bitmap, { ...look.rect, ...size }), crop(target.bitmap, { ...other.rect, ...size }));
    if (share > PICTURE_CHANGE) visual('image', subjectOf(reference.looks, a), `O desenho é diferente em ${Math.round(share * 100)}% da área`, look.rect, other.rect, share > 0.2 ? 'medium' : 'low', `${look.role}|${normal(look.name).slice(0, 80)}`);
  }

  // Where something moved or changed size, the picture differs for a reason that is already known.
  const known = differences.flatMap(({ reference: at, target: there }) => [at, there]).filter((rect) => rect !== null);
  for (const [a, b] of pairs) {
    if (a === 0) continue;
    const [from, to] = [reference.looks[a]!.rect, target.looks[b]!.rect];
    // Letters are never drawn the same by two programs, and were already compared by what they have in common.
    if (isWindow && reference.looks[a]!.font) known.push(from, to);
    else if ((['x', 'y', 'width', 'height'] as const).some((key) => Math.abs(from[key] - to[key]) > 0.05)) known.push(from, to);
  }
  let count = 0;
  for (const { rect, share } of picture.regions) {
    if (count === MAX_REGIONS) break;
    if (known.some((other) => meets(rect, other, 12))) continue;
    count += 1;
    // The smallest thing around it says where it is.
    const around = reference.looks.reduce((best, look, at) => (look.kind !== 'page' && meets(look.rect, rect) && (best < 0 || look.rect.width * look.rect.height < reference.looks[best]!.rect.width * reference.looks[best]!.rect.height) ? at : best), -1);
    const place = `${Math.round(rect.x)}, ${Math.round(rect.y)}`;
    visual('visual', around < 0 ? `Área em ${place}` : subjectOf(reference.looks, around), `A imagem é diferente em uma área de ${rect.width} × ${rect.height}, e as medidas não dizem por quê`, rect, rect, rect.width * rect.height * share > 1500 ? 'medium' : 'low', around < 0 ? `${Math.round(rect.x / 48)},${Math.round(rect.y / 48)}` : normal(subjectOf(reference.looks, around)));
  }
  const isIgnored = ({ reference: at, target: there }: Difference) => ignored.some((area) => (at ? covers(area, at) : there !== null && covers(area, there)));
  return { differences: differences.filter((difference) => !isIgnored(difference)), picture, pairs };
}

/** What shows through a window that is this tall, `top` pixels down the page. Measured from there, with the parents renumbered. */
export function visible(looks: Look[], height: number, top = 0): Look[] {
  const places = new Map<number, number>([[-1, -1]]);
  return looks.flatMap((look, at) => {
    const [from, to] = [Math.max(0, look.rect.y - top), Math.min(height, look.rect.y + look.rect.height - top)];
    if (to <= from || !places.has(look.parent)) return [];
    places.set(at, places.size - 1);
    return [{ ...look, parent: places.get(look.parent)!, rect: { ...look.rect, y: from, height: to - from } }];
  });
}

/** Marks what is new since the last time, and finds what is gone. */
export function sinceLast(findings: Omit<Finding, 'isNew'>[], last: ScreenResult | null): { findings: Finding[]; resolved: Finding[] } {
  // What the AI pointed out is told anew each time it is asked, so its absence means nothing.
  const before = new Set(last?.findings.map(({ key }) => key));
  const now = new Set(findings.map(({ key }) => key));
  return {
    findings: findings.map((finding) => ({ ...finding, isNew: last !== null && !before.has(finding.key) })),
    resolved: last?.findings.filter(({ key, property }) => !now.has(key) && property !== 'observation') ?? [],
  };
}

interface Seen {
  screen: Screen;
  result: ScreenResult;
  reference: Look[];
  target: Look[];
  pairs: Pairs;
  place: string;
}

const wordsOf = (looks: Look[]) => new Set(looks.flatMap(({ kind, text }) => (kind === 'text' && text ? [normal(text)] : [])));
const shareOf = (wanted: Set<string>, text: string) => (wanted.size ? [...wanted].filter((words) => text.includes(words)).length / wanted.size : 0);

/** One run over some of the screens. */
export async function review(project: Project, screens: Screen[], folder: string, lastOf: (screenId: string) => ScreenResult | null, { links }: { links: boolean }, tools: ReviewTools): Promise<Run['screens']> {
  const { view, openTarget, waitForUser, onWork, signal } = tools;
  const boards = new Map(project.reference.boards.map((board) => [board.id, board]));
  const all: Seen[] = [];
  const results: ScreenResult[] = [];
  const known = new Map<string, Set<string>>();

  for (const [index, screen] of screens.entries()) {
    signal.throwIfAborted();
    onWork(`Comparando “${screen.title}” (${index + 1} de ${screens.length})`);
    const result: ScreenResult = { screenId: screen.id, title: screen.title, width: screen.width, height: screen.height, error: null, images: null, difference: 0, findings: [], resolved: [], notes: [], controls: [], summary: null };
    results.push(result);
    try {
      const board = boards.get(screen.boardId);
      if (!board) throw new Error('Esta tela não existe mais no protótipo. Escolha outra.');
      const seen = await capture(screen, board, result);
      all.push(seen);
    } catch (error) {
      signal.throwIfAborted();
      // The others still get their turn.
      result.error = error instanceof Error ? error.message : String(error);
    }
  }

  // Going back in a program to try the next one is not something it always allows.
  if (links && project.target.kind === 'window') all[0]?.result.notes.push('As ligações entre telas só são testadas em sites.');
  else if (links) for (const seen of all) await checkLinks(seen);
  const notes = view.notes();
  for (const result of results) {
    result.notes.push(...notes);
    if (result.error) continue;
    Object.assign(result, sinceLast(result.findings, lastOf(result.screenId)));
  }
  return results;

  async function capture(screen: Screen, board: Board, result: ScreenResult): Promise<Seen> {
    const isWindow = project.target.kind === 'window';
    const hasSecret = screen.steps.some((step) => step.do === 'type' && step.secret);
    const lookAtReference = async () => {
      const page = await view.open(board, screen);
      try {
        const steps = await follow(page, screen.referenceSteps, waitForUser).catch((error: Error) => {
          throw new Error(`No protótipo, ${error.message}`);
        });
        const shot = await page.capture(isWindow);
        shot.notes.unshift(...steps);
        return board.kind === 'image' ? { shot: { ...shot, looks: [], notes: [] }, controls: [] } : { shot, controls: (await page.controls()).map(({ role, name, text, path, x, y }): Locator => ({ role, name, text, path, x, y })) };
      } finally {
        page.close();
      }
    };
    const lookAtTarget = async () => {
      const target = await openTarget(screen, hasSecret);
      try {
        await target.open(screen.url);
        const notes = await follow(target, screen.steps, waitForUser);
        const shot = await target.capture();
        return { shot: { ...shot, notes: [...notes, ...shot.notes] }, place: target.place() };
      } finally {
        target.close();
      }
    };
    const [first, second] = await Promise.all([settled(lookAtReference()), settled(lookAtTarget())]);
    const [reference, target] = [unwrap(first), unwrap(second)];
    const sides = { reference: { looks: reference.shot.looks, bitmap: bitmapOf(reference.shot.png) }, target: { looks: target.shot.looks, bitmap: bitmapOf(target.shot.png) } };
    const seen = sides.target.bitmap.height;
    if (isWindow && sides.reference.bitmap.height > seen + 1) {
      // A window only shows what fits in it, and a page is seen whole.
      const top = Math.round(Math.min(reference.shot.top, sides.reference.bitmap.height - seen));
      result.notes.push(`Do protótipo, só foram comparados ${top ? `${seen} px a partir de ${top} px` : `os ${seen} px de cima`}, que é o que cabe na janela. Para o resto, crie outra tela com o passo de rolar nos dois lados.`);
      sides.reference = { looks: visible(sides.reference.looks, seen, top), bitmap: crop(sides.reference.bitmap, { x: 0, y: top, width: sides.reference.bitmap.width, height: seen }) };
      reference.shot.png = toPng(sides.reference.bitmap);
    }
    const { differences, picture, pairs } = compareCaptures(sides.reference, sides.target, screen.ignored, isWindow);
    const images = { reference: `${screen.id}-reference.png`, target: `${screen.id}-target.png`, difference: `${screen.id}-difference.png` };
    await Promise.all([writeFile(join(folder, images.reference), reference.shot.png), writeFile(join(folder, images.target), target.shot.png), writeFile(join(folder, images.difference), toPng(picture.image))]);
    const label = (side: string) => (shot: Capture) => shot.notes.map((note) => `${side}: ${note}`);
    Object.assign(result, {
      images,
      difference: picture.share,
      findings: differences.map((difference): Finding => ({ ...difference, isNew: false, opinion: null })),
      notes: [...result.notes, ...label('Protótipo')(reference.shot), ...label('Aplicação')(target.shot)],
      controls: reference.controls,
    });
    return { screen, result, reference: sides.reference.looks, target: target.shot.looks, pairs, place: target.place };
  }

  /** Clicks in the application on what is a link in the prototype, and sees whether it leads to the same screen. */
  async function checkLinks({ screen, result, reference, target, pairs, place }: Seen): Promise<void> {
    const found = new Map<string, { at: number; board: Board }>();
    reference.forEach(({ link, kind }, at) => {
      const board = link && kind !== 'field' ? view.boardOf(link) : null;
      const id = board && `${board.id}|${normal(reference[at]!.name || reference[at]!.text)}`;
      if (board && id && board.id !== screen.boardId && pairs.has(at) && !found.has(id)) found.set(id, { at, board });
    });
    for (const { at, board } of [...found.values()].slice(0, MAX_LINKS)) {
      signal.throwIfAborted();
      const subject = subjectOf(reference, at);
      onWork(`Testando a ligação ${subject} em “${screen.title}”`);
      const there = target[pairs.get(at)!]!;
      const on: Locator = { role: there.role, name: there.name, text: there.text, path: '', x: there.rect.x + there.rect.width / 2, y: there.rect.y + there.rect.height / 2 };
      if (isSerious({ do: 'click', on })) {
        result.notes.push(`A ligação ${subject} não foi testada, porque pode apagar algo ou sair da conta.`);
        continue;
      }
      if (screen.steps.some((step) => (step.do === 'type' && step.secret) || step.risky)) {
        result.notes.push('As ligações não foram testadas, porque os passos desta tela pedem você.');
        return;
      }
      const wrong = await followLink(screen, board, on, place, reference);
      if (wrong) result.findings.push({ key: `link|r|${board.id}|${normal(there.name || there.text).slice(0, 80)}`, property: 'link', subject, text: wrong, expected: board.title, actual: null, severity: 'high', reference: reference[at]!.rect, target: there.rect, isNew: false, opinion: null });
    }
  }

  /** What is wrong with where it led, or null. */
  async function followLink(screen: Screen, board: Board, on: Locator, place: string, from: Look[]): Promise<string | null> {
    const page = await openTarget(screen, false);
    let text: string;
    let arrived: string;
    try {
      await page.open(screen.url);
      await follow(page, screen.steps, waitForUser);
      await page.act({ do: 'click', on });
      text = normal(await page.text());
      arrived = page.place();
    } catch (error) {
      signal.throwIfAborted();
      return `Não foi possível clicar: ${error instanceof Error ? error.message : String(error)}`;
    } finally {
      page.close();
    }
    if (arrived !== place && all.some((seen) => seen.screen.boardId === board.id && seen.place === arrived)) return null;
    const expected = shareOf(await wordsOfBoard(board), text);
    const stayed = shareOf(wordsOf(from), text);
    // Real data changes much of what is written. Leaving for a page that is more like the other one is enough.
    if (expected > 0 && expected >= stayed && (expected >= 0.5 || arrived !== place)) return null;
    if (arrived === place && stayed >= 0.5) return `Deveria levar a “${board.title}”, e continua na mesma tela`;
    const other = all.find((seen) => seen.place === arrived && seen.screen.boardId !== board.id);
    const name = other && project.reference.boards.find(({ id }) => id === other.screen.boardId)?.title;
    return `Deveria levar a “${board.title}”, e levou a ${name ? `“${name}”` : arrived}`;
  }

  async function wordsOfBoard(board: Board): Promise<Set<string>> {
    const seen = all.find(({ screen, reference }) => screen.boardId === board.id && !screen.referenceSteps.length && reference.length);
    if (seen) return wordsOf(seen.reference);
    if (!known.has(board.id)) {
      const page = await view.open(board, { width: board.width, height: Math.min(board.height, 1000) });
      try {
        known.set(board.id, wordsOf((await page.capture()).looks));
      } finally {
        page.close();
      }
    }
    return known.get(board.id)!;
  }
}

/** Both sides finish before a failure is told, so no window is left behind working. */
const settled = <T>(work: Promise<T>) => work.then((value) => ({ value }), (error: unknown) => ({ error }));
function unwrap<T>(outcome: { value: T } | { error: unknown }): T {
  if ('error' in outcome) throw outcome.error;
  return outcome.value;
}
