import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { ask, type Answer as AskAnswer } from '@platform/main/ask';
import type { AgentProvider } from '@platform/main/providers/types';
import type { ProviderId } from '@platform/shared/provider';
import type { Attachment, TokenUsage } from '@platform/shared/session';
import { describe, isJudgeable, TIE, type Answer, type Comparison, type JudgeRequest, type Kind, type Participant, type Spent, type Verdict, type Work } from '@tool/shared/comparison';
import type { AiCompareEvent } from '@tool/shared/ipc';
import { hideNames, judgePrompt, readOpinion, shuffle } from './judge';
import type { Store } from './store';
import { prepareFolder } from './support-files';

/** How often what an answer says goes to the page and to the disk. */
const SHOW_EVERY = 80;
const SAVE_EVERY = 3000;
/** For a CLI that does not leave when told to. */
const PATIENCE = 5000;

const BUSY = 'Já há uma comparação em andamento. Espere terminar ou pare-a.';

export interface Request {
  prompt: string;
  kind: Kind;
  attachments: Attachment[];
  participants: Participant[];
}

interface Services {
  providers: Record<ProviderId, AgentProvider>;
  store: Store;
  /** Where the AIs work, each in a folder of its own. */
  folder: string;
  broadcast: (event: AiCompareEvent) => void;
  /** Everyone has answered, or the judge has decided. */
  onFinished?: (comparison: string, text: string) => void;
  /** Milliseconds a new piece of an answer may wait to be saved. */
  saveEvery?: number;
}

const spentOf = (usage: TokenUsage | null): Spent | null => usage && { input: usage.input, cached: usage.cached, output: usage.output, costUsd: usage.costUsd };
const messageOf = (reason: unknown) => (reason instanceof Error ? reason.message : String(reason));
const settingsOf = ({ model, effort }: Participant) => ({ model, effort, permission: 'ask' as const });

/** Runs one comparison or one judgement at a time: two would compete, and their times would say nothing. */
export class Runner {
  private work: (Work & { answers: Answer[]; stops: Map<string, AbortController> }) | null = null;
  private settled: Promise<unknown> = Promise.resolve();
  private closed = false;

  constructor(private readonly services: Services) {}

  current(): Work | null {
    return this.work && { comparison: this.work.comparison, what: this.work.what };
  }

  /** As it is now, with what has arrived since it was last saved. */
  get(id: string): Comparison {
    const saved = this.services.store.get(id);
    const live = this.work?.comparison === id ? this.work.answers : [];
    return { ...saved, answers: saved.answers.map((answer) => ({ ...(live.find((item) => item.id === answer.id) ?? answer) })) };
  }

  async start({ participants, ...request }: Request): Promise<Comparison> {
    const answers = participants.map((participant): Answer => ({ ...participant, id: randomUUID(), status: 'running', text: '', error: null, spent: null, took: null, firstWord: null }));
    const comparison: Comparison = { ...request, id: randomUUID(), createdAt: Date.now(), answers, verdict: { winner: null, note: '' }, judgements: [] };
    await this.occupy({ comparison: comparison.id, what: 'answers' }, answers, async () => {
      const places = await Promise.all(answers.map((_, index) => this.prepare(index, comparison)));
      this.services.store.add(comparison);
      this.services.broadcast({ type: 'history' });
      return () => this.askAll(comparison, answers, places);
    });
    return this.get(comparison.id);
  }

  async retry(id: string, answerId: string): Promise<void> {
    const comparison = this.services.store.get(id);
    const index = comparison.answers.findIndex((item) => item.id === answerId);
    const before = comparison.answers[index];
    if (!before || (before.status !== 'failed' && before.status !== 'stopped')) throw new Error('Só dá para tentar de novo uma resposta que falhou ou foi parada.');
    if (comparison.verdict.winner !== null || comparison.judgements.length) throw new Error('Esta comparação já foi avaliada sem essa resposta. Repita-a em uma nova.');
    const answer: Answer = { ...before, status: 'running', text: '', error: null, spent: null, took: null, firstWord: null };
    await this.occupy({ comparison: id, what: 'answers' }, [answer], async () => {
      const place = await this.prepare(index, comparison);
      return () => this.askAll(comparison, [answer], [place]);
    });
  }

  /** Resolves when the judge has decided, or was stopped. */
  async judge(id: string, { criteria, ...judge }: JudgeRequest): Promise<void> {
    const comparison = this.services.store.get(id);
    if (!isJudgeable(comparison)) throw new Error('São precisas pelo menos duas respostas completas para avaliar.');
    const seen = shuffle(comparison.answers.filter(({ status }) => status === 'done'));
    const control = new AbortController();
    let judging!: Promise<void>;
    await this.occupy({ comparison: id, what: 'judge' }, [], async () => {
      const cwd = join(this.services.folder, 'juiz');
      const attachments = await prepareFolder(cwd, comparison.attachments);
      this.work!.stops.set('judge', control);
      const prompt = judgePrompt({ request: comparison.prompt, answers: seen.map(({ text }) => hideNames(text, comparison.answers, comparison.prompt)), criteria, hasAttachments: attachments.length > 0 });
      const decide = async () => {
        const { answer, left } = stoppable(control.signal, ask(this.services.providers[judge.provider], { cwd, prompt, attachments, settings: settingsOf(judge), signal: control.signal }));
        try {
          this.keepOpinion(id, judge, criteria, seen, await answer);
        } finally {
          await left();
        }
      };
      return () => (judging = decide());
    });
    await judging.catch((error: unknown) => {
      if (!control.signal.aborted) throw error;
    });
  }

  private keepOpinion(id: string, judge: Participant, criteria: string[], seen: Answer[], { text, usage, took, error }: AskAnswer): void {
    if (error) throw new Error(error);
    const opinion = readOpinion(text, seen.length, criteria.length);
    if (!opinion) throw new Error(`A IA não respondeu no formato pedido, então nada foi guardado. Ela disse: ${text.slice(0, 300) || 'nada'}`);
    this.services.store.addJudgement(id, {
      ...judge,
      id: randomUUID(),
      at: Date.now(),
      criteria,
      order: seen.map((answer) => answer.id),
      marks: Object.fromEntries(seen.map((answer, index) => [answer.id, opinion.marks[index]!])),
      best: opinion.best === null ? null : seen[opinion.best]!.id,
      reason: opinion.reason,
      spent: spentOf(usage),
      took,
    });
    this.services.broadcast({ type: 'judged', comparison: id });
    this.services.broadcast({ type: 'history' });
    this.services.onFinished?.(id, `${describe(judge)} avaliou as respostas`);
  }

  stop(answer: string | null): void {
    for (const [id, control] of this.work?.stops ?? []) if (answer === null || id === answer) control.abort(new Error('Parada.'));
  }

  setVerdict(id: string, verdict: Verdict): void {
    const { answers } = this.get(id);
    if (verdict.winner !== null) {
      if (!isJudgeable({ answers })) throw new Error('Para escolher, todos precisam ter terminado, com pelo menos duas respostas completas.');
      if (verdict.winner !== TIE && !answers.some((answer) => answer.id === verdict.winner && answer.status === 'done')) throw new Error('Só uma resposta completa pode ser a melhor.');
    }
    this.services.store.setVerdict(id, verdict);
    this.services.broadcast({ type: 'history' });
  }

  setKind(id: string, kind: Kind): void {
    this.services.store.setKind(id, kind);
    this.services.broadcast({ type: 'history' });
  }

  /** Returns the files it had. */
  remove(id: string): Attachment[] {
    if (this.work?.comparison === id) throw new Error('Pare a comparação antes de excluí-la.');
    const { attachments } = this.services.store.get(id);
    this.services.store.remove(id);
    this.services.broadcast({ type: 'history' });
    return attachments;
  }

  async dispose(): Promise<void> {
    this.closed = true;
    this.stop(null);
    await this.settled;
  }

  /** Holds the place from before the first wait, so two quick clicks never start two. `begin` gets ready and returns what to run. */
  private async occupy(work: Work, answers: Answer[], begin: () => Promise<() => Promise<unknown>>): Promise<void> {
    if (this.work) throw new Error(BUSY);
    this.work = { ...work, answers, stops: new Map() };
    const leave = () => {
      this.work = null;
      this.services.broadcast({ type: 'work', work: null });
    };
    try {
      const run = await begin();
      if (this.closed) throw new Error('O programa está fechando.');
      this.services.broadcast({ type: 'work', work });
      this.settled = run().then(leave, leave);
    } catch (error) {
      leave();
      throw error;
    }
  }

  private prepare(index: number, { attachments }: Comparison) {
    const cwd = join(this.services.folder, String(index + 1));
    return prepareFolder(cwd, attachments).then((files) => ({ cwd, files }));
  }

  private async askAll(comparison: Comparison, answers: Answer[], places: { cwd: string; files: Attachment[] }[]): Promise<void> {
    await Promise.all(answers.map((answer, index) => this.askOne(comparison, answer, places[index]!)));
    if (this.closed) return;
    const done = answers.filter(({ status }) => status === 'done').length;
    this.services.onFinished?.(comparison.id, done === 1 ? '1 resposta completa' : `${done} respostas completas`);
  }

  private async askOne({ id: comparison, prompt }: Comparison, answer: Answer, { cwd, files }: { cwd: string; files: Attachment[] }): Promise<void> {
    const { store, broadcast, providers, saveEvery = SAVE_EVERY } = this.services;
    const control = new AbortController();
    this.work!.stops.set(answer.id, control);
    const started = Date.now();
    answer.startedAt = started;
    broadcast({ type: 'answer', comparison, answer: { ...answer } });
    let shown = '';
    let timer: NodeJS.Timeout | null = null;
    let saving: NodeJS.Timeout | null = null;
    const save = () => {
      saving = null;
      try {
        store.saveAnswer(answer);
      } catch (error) {
        answer.error = `A resposta não pôde ser guardada: ${messageOf(error)}`;
      }
    };
    const show = () => {
      timer = null;
      // Almost always only grows. When the CLI rewrites it, all of it goes again.
      const from = answer.text.startsWith(shown) ? shown.length : 0;
      shown = answer.text;
      broadcast({ type: 'answer-text', comparison, answer: answer.id, from, text: shown.slice(from) });
    };
    const onText = (text: string) => {
      if (answer.status !== 'running' || text === answer.text) return;
      answer.firstWord ??= Date.now() - started;
      answer.text = text;
      timer ??= setTimeout(show, SHOW_EVERY);
      // Has a clock of its own: the next piece may take long, or never come.
      saving ??= setTimeout(save, saveEvery);
    };
    const finish = (changes: Partial<Answer>) => {
      if (timer) clearTimeout(timer);
      if (saving) clearTimeout(saving);
      Object.assign(answer, { took: Date.now() - started, ...changes });
      this.work?.stops.delete(answer.id);
      save();
      broadcast({ type: 'answer', comparison, answer: { ...answer } });
      broadcast({ type: 'history' });
    };
    const asking = stoppable(control.signal, ask(providers[answer.provider], { cwd, prompt, attachments: files, settings: settingsOf(answer), onText, signal: control.signal }));
    try {
      const { text, usage, error } = await asking.answer;
      if (error) finish({ status: 'failed', text, error });
      else if (!text) finish({ status: 'failed', error: 'A IA terminou sem responder nada.' });
      else finish({ status: 'done', text, spent: spentOf(usage) });
    } catch (error) {
      finish(control.signal.aborted ? { status: 'stopped' } : { status: 'failed', error: messageOf(error) });
    }
    await asking.left();
  }
}

/** Stopping shows at once. `left` resolves when the CLI is gone and its folder is free, or has taken too long. */
function stoppable(signal: AbortSignal, asking: Promise<AskAnswer>) {
  const stopped = new Promise<never>((_, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true }));
  return {
    answer: Promise.race([asking, stopped]),
    left: () => Promise.race([asking.then(() => {}, () => {}), new Promise<void>((resolve) => setTimeout(resolve, PATIENCE).unref())]),
  };
}
