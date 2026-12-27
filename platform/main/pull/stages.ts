import { z } from 'zod';
import type { CodeFinding, PullInfo, StageStatus, Understanding } from '@platform/shared/pull';
import { parseReply } from '@platform/main/reply';
import { LENSES, lensPrompt, understandPrompt, verifyPrompt } from './prompts';

const text = z.string().trim().max(4000).catch('');
const texts = z.array(z.string().max(1000)).max(100).catch([]);
const severity = z.enum(['critical', 'high', 'medium', 'low']);
const understanding: z.ZodType<Understanding> = z.object({ summary: text, impact: z.enum(['none', 'low', 'high']), behaviors: texts, screens: texts, risks: texts });
/** A list of what was not read that comes wrong is asked for again: taken as empty, it would hide a gap. */
const found = z.object({
  findings: z.array(z.object({ severity, title: z.string().trim().min(1).max(500), file: z.string().max(1000).catch(''), line: z.number().int().min(0).catch(0), scenario: text, evidence: text, fix: text })).max(100),
  unreviewed: z.array(z.object({ file: z.string().max(1000), reason: text })).default([]),
});
const verified = z.object({ results: z.array(z.object({ id: z.string(), verdict: z.enum(['confirmed', 'refuted', 'uncertain']), severity: severity.optional().catch(undefined), reason: text, duplicate_of: z.string().catch('') })) });

/** Asked at the same time. More, and the plan of the user hits its limits. */
const AT_ONCE = 3;

/** The parts of a review that this does. A tool may have others. */
export type CodeStage = 'understand' | 'code' | 'verify';

export interface CodeReview {
  id: string;
  info: PullInfo;
  diff: string;
  /** The AIs that share the lenses, by name. */
  reviewers: string[];
  /** Every one of them looks through every lens, in place of sharing them. */
  deep?: boolean;
  /**
   * Asks who reviews, or who checks what `by` found, which is always another conversation. Tells who
   * answered, that may be another one when the first could not.
   */
  ask(who: 'reviewer' | 'verifier', prompt: string, by: string): Promise<{ text: string; by: string }>;
  stage(id: CodeStage, status: StageStatus, detail?: string): void;
  tell(change: { understanding?: Understanding; findings?: CodeFinding[]; gap?: string }): void;
  signal: AbortSignal;
}

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));
const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

/** The path as Git writes it. */
const tidy = (file: string) => file.trim().replaceAll('\\', '/').replace(/^(\.\/|\/)+/, '');

/** How much each one weighs in the verdict. */
const CERTAINTY: Record<CodeFinding['status'], number> = { refuted: 0, pending: 1, uncertain: 1, confirmed: 2 };

/** Takes out the copies of a finding. The one that stays keeps the worst severity and the names of all the lenses. */
export function mergeCopies(findings: CodeFinding[], copies: Map<string, string>): CodeFinding[] {
  const kept = new Map(findings.map((finding) => [finding.id, { ...finding }]));
  for (const [id, of] of copies) {
    const [copy, main] = [kept.get(id), kept.get(of)];
    // One that is a copy of something less certain, or of another copy, stays: it may be all that is left of it.
    if (!copy || !main || copy === main || copies.has(of) || CERTAINTY[copy.status] > CERTAINTY[main.status]) continue;
    const order = severity.options;
    if (copy.status === 'confirmed' && order.indexOf(copy.severity) < order.indexOf(main.severity)) main.severity = copy.severity;
    if (!main.lens.includes(copy.lens)) main.lens += `, ${copy.lens}`;
    kept.delete(id);
  }
  return [...kept.values()];
}

/** Understands the change, looks at it through each lens, and has everything that was found checked by another conversation. */
export async function reviewCode({ id, info, diff, reviewers, deep = false, ask, stage, tell, signal }: CodeReview): Promise<void> {
  /** An answer in the wrong form is asked for once more. What the user stopped is not. */
  async function answer<T>(who: 'reviewer' | 'verifier', prompt: string, schema: z.ZodType<T>, wanted = reviewers[0]!): Promise<{ reply: T; by: string }> {
    const once = async () => {
      const { text: said, by } = await ask(who, prompt, wanted);
      return { reply: parseReply(said, schema), by };
    };
    try {
      return await once();
    } catch {
      signal.throwIfAborted();
      return once();
    }
  }
  /** A part that fails does not stop the others. It is told, and the pull request cannot be approved. */
  async function attempt(name: CodeStage, work: () => Promise<string>): Promise<void> {
    signal.throwIfAborted();
    stage(name, 'running');
    try {
      stage(name, 'done', await work());
    } catch (error) {
      signal.throwIfAborted();
      stage(name, 'failed', messageOf(error));
    }
  }

  let known: Understanding | null = null;
  await attempt('understand', async () => {
    known = (await answer('reviewer', understandPrompt({ id, info, diff, understanding: null }), understanding)).reply;
    tell({ understanding: known });
    return known.summary;
  });
  const material = { id, info, diff, understanding: known };

  let findings: CodeFinding[] = [];
  await attempt('code', async () => {
    const unread: Map<string, string>[] = [];
    const waiting = LENSES.flatMap((lens, index) => (deep ? reviewers : [reviewers[index % reviewers.length]!]).map((who) => ({ lens, who })));
    const { length } = waiting;
    let done = 0;
    let lastError = '';
    const next = async (): Promise<void> => {
      for (let turn = waiting.shift(); turn; turn = waiting.shift()) {
        const { lens, who } = turn;
        try {
          const { reply, by } = await answer('reviewer', lensPrompt(material, lens), found, who);
          findings = [...findings, ...reply.findings.map((finding, index): CodeFinding => ({ ...finding, id: `A${String(findings.length + index + 1).padStart(2, '0')}`, lens: lens.name, file: tidy(finding.file), status: 'pending', note: '', by }))];
          unread.push(new Map(reply.unreviewed.map(({ file, reason }) => [tidy(file), reason])));
          tell({ findings });
        } catch (error) {
          signal.throwIfAborted();
          lastError = messageOf(error);
          tell({ gap: `A lente “${lens.name}” não rodou: ${lastError}` });
        }
        stage('code', 'running', `${(done += 1)} de ${length} lentes`);
      }
    };
    await Promise.all(Array.from({ length: AT_ONCE }, next));
    if (!unread.length) throw new Error(`Nenhuma lente rodou. ${lastError}`);
    // Each lens reads what matters to it. Only what none of them read was left out.
    const skipped = info.files.filter((file) => unread.every((list) => list.has(file)));
    if (skipped.length) tell({ gap: `${plural(skipped.length, 'arquivo não foi lido', 'arquivos não foram lidos')} por completo: ${skipped.slice(0, 5).join(', ')}${skipped.length > 5 ? ' e outros' : ''}.` });
    return plural(findings.length, 'achado', 'achados');
  });

  if (!findings.length) return stage('verify', 'skipped', 'Nada para conferir');
  await attempt('verify', async () => {
    const copies = new Map<string, string>();
    // By who found them, because who checks is another one whenever there is one.
    for (const finder of new Set(findings.map(({ by }) => by!))) {
      const mine = findings.filter(({ by }) => by === finder);
      const { reply, by: checkedBy } = await answer('verifier', verifyPrompt(material, mine, findings.filter(({ by }) => by !== finder)), verified, finder);
      const opinions = new Map(reply.results.map((result) => [result.id, result]));
      findings = findings.map((finding): CodeFinding => {
        const opinion = finding.by === finder ? opinions.get(finding.id) : undefined;
        if (!opinion) return finding;
        if (opinion.duplicate_of) copies.set(finding.id, opinion.duplicate_of);
        return { ...finding, status: opinion.verdict, severity: opinion.severity ?? finding.severity, note: opinion.reason, checkedBy };
      });
      tell({ findings });
    }
    findings = mergeCopies(findings, copies);
    tell({ findings });
    const count = (status: CodeFinding['status']) => findings.filter((finding) => finding.status === status).length;
    return `${plural(count('confirmed'), 'confirmado', 'confirmados')}, ${plural(count('refuted'), 'refutado', 'refutados')}, ${plural(count('uncertain') + count('pending'), 'sem certeza', 'sem certeza')}`;
  });
}
