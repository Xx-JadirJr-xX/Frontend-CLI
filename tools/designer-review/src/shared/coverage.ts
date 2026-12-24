import { statusOf, type Board, type Project, type ScreenResult } from './model';

/** How each screen of the prototype stands. Told by the measures, and never by who made them. */
export type Verdict = 'same' | 'different' | 'missing' | 'unverified';

export const VERDICTS: Record<Verdict, string> = { same: 'Conforme', different: 'Com diferenças', missing: 'Não implementada', unverified: 'Não verificada' };

export interface BoardVerdict {
  board: Board;
  verdict: Verdict;
  /** Why, in words for the user. */
  why: string;
  /** Something of it was not measured, and nobody said why. Also when the rest of it already shows differences. */
  pending: boolean;
  /** The screens that compare it, by id. */
  screens: string[];
}

/** The last time a screen was compared. */
export interface Latest {
  at: number;
  result: ScreenResult;
}

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

/**
 * Every screen of the prototype, with none left out. One is only as it should be when all that
 * compares it was measured, in this review, and nothing is left but what the user chose to ignore.
 */
export function coverageOf(project: Project, latest: Record<string, Latest>): BoardVerdict[] {
  const { audit, decisions } = project;
  return project.reference.boards.map((board): BoardVerdict => {
    const screens = project.screens.filter(({ boardId }) => boardId === board.id);
    const note = audit?.notes[board.id];
    const problems: string[] = [];
    const told = (verdict: Verdict, why: string): BoardVerdict => ({ board, verdict, why, screens: screens.map(({ id }) => id), pending: verdict !== 'missing' && !note && (problems.length > 0 || !screens.length) });
    const excuse = note?.status === 'unverified' ? note.why : '';
    const measured: { at: number; result: ScreenResult }[] = [];
    for (const screen of screens) {
      const last = latest[screen.id];
      const named = screens.length > 1 ? `“${screen.title}”: ` : '';
      if (!last) problems.push(`${named || 'Ainda '}${named ? 'ainda ' : ''}não foi comparada.`);
      else if (audit && last.at < audit.startedAt) problems.push(`${named}${named ? 'só' : 'Só'} foi comparada antes desta revisão.`);
      else if (last.result.error) problems.push(`${named}${last.result.error}`);
      else measured.push(last);
    }
    // What was measured after it was said to be missing shows that it is there.
    if (note?.status === 'missing' && !measured.some(({ at }) => at > note.at)) return told('missing', note.why);
    const open = measured.flatMap(({ result }) => result.findings.filter((finding) => statusOf(result.screenId, finding, decisions) !== 'ignored'));
    if (open.length) {
      const judged = open.filter(({ opinion }) => opinion);
      const defects = judged.filter(({ opinion }) => opinion!.verdict === 'defect').length;
      const opinion = judged.length ? ` Para a IA, ${plural(defects, 'é defeito', 'são defeitos')} e ${judged.length - defects} não.` : '';
      return told('different', `${plural(open.length, 'diferença', 'diferenças')}.${opinion}${problems.length ? ` Falta verificar: ${[excuse, ...problems].filter(Boolean).join(' ')}` : ''}`);
    }
    if (!screens.length || problems.length) return told('unverified', [excuse, screens.length ? problems.join(' ') : 'Não está entre as telas comparadas.'].filter(Boolean).join(' '));
    const decided = measured.reduce((count, { result }) => count + result.findings.length, 0);
    return told('same', decided ? `Só ${plural(decided, 'diferença que você ignorou', 'diferenças que você ignorou')}.` : 'Nenhuma diferença medida.');
  });
}

export const countOf = (coverage: BoardVerdict[], verdict: Verdict) => coverage.filter((item) => item.verdict === verdict).length;
/** The coverage in one line. */
export const inShort = (coverage: BoardVerdict[]) => (Object.keys(VERDICTS) as Verdict[]).flatMap((verdict) => (countOf(coverage, verdict) ? [`${VERDICTS[verdict]}: ${countOf(coverage, verdict)}`] : [])).join(' · ');
