import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_CRITERIA, TIE, type Summary } from '@tool/shared/comparison';
import { scoreboard } from '@tool/shared/scoreboard';
import { Store } from '@tool/main/store';
import { answer, comparison, facts, participant, temporary } from './fakes';

const [low, high, claude] = [participant('codex', 'luna', 'low'), participant('codex', 'luna', 'high'), participant('claude', 'opus')];
const spent = (output: number, costUsd: number | null = null) => ({ input: 10, cached: 0, output, costUsd });
const summary = (id: string, answers: Summary['answers'], changes: Partial<Summary> = {}): Summary => ({ id, createdAt: 0, title: id, kind: 'code', winner: null, answers, ...changes });
const short = (history: Summary[], joinEfforts = false, kind: Summary['kind'] | null = null) =>
  scoreboard(history, { kind, joinEfforts }).map(({ modelName, effort, disputes, wins, ties, failures }) => [`${modelName} ${effort ?? '-'}`, disputes, wins, ties, failures]);

describe('o placar', () => {
  const history = [
    summary('1', [facts('a', low), facts('b', claude)], { winner: 'b' }),
    summary('2', [facts('c', low), facts('d', claude), facts('e', high, { status: 'failed', spent: null })], { winner: TIE }),
    summary('3', [facts('f', low), facts('g', claude)], { winner: 'f', kind: 'writing' }),
    // Not decided yet: only its times count.
    summary('4', [facts('h', low, { took: 5000 }), facts('i', claude)]),
  ];

  it('conta vitórias, empates e falhas do que o usuário decidiu', () => {
    expect(short(history)).toEqual([
      ['Modelo luna low', 3, 1, 1, 0],
      ['Modelo opus -', 3, 1, 1, 0],
      ['Modelo luna high', 0, 0, 0, 1],
    ]);
    expect(short(history, false, 'writing')).toEqual([
      ['Modelo luna low', 1, 1, 0, 0],
      ['Modelo opus -', 1, 0, 0, 0],
    ]);
  });

  it('junta os esforços sem pôr um modelo contra ele mesmo', () => {
    const efforts = [summary('5', [facts('j', low), facts('k', high)], { winner: 'k' }), summary('6', [facts('l', low), facts('m', high), facts('n', claude)], { winner: 'l' })];
    expect(short(efforts, true)).toEqual([
      ['Modelo luna -', 1, 1, 0, 0],
      ['Modelo opus -', 1, 0, 0, 0],
    ]);
    expect(short(efforts)).toContainEqual(['Modelo luna high', 2, 1, 0, 0]);
  });

  it('faz as médias só do que foi informado, e conta o juiz à parte', () => {
    const [first, second] = scoreboard([summary('7', [facts('o', claude, { spent: spent(100, 0.02) }), facts('p', low, { spent: spent(50) })], { judged: 'p' }), summary('8', [facts('q', claude, { spent: spent(300, 0.04), took: 3000 }), facts('r', low, { status: 'stopped', spent: null })])], { kind: null, joinEfforts: false });
    expect([first, second].find((score) => score!.provider === 'claude')).toMatchObject({ output: 200, took: 2000, judged: 1, judgeWins: 0, disputes: 0 });
    expect([first, second].find((score) => score!.provider === 'claude')!.costUsd).toBeCloseTo(0.03);
    expect([first, second].find((score) => score!.provider === 'codex')).toMatchObject({ output: 50, costUsd: null, judged: 1, judgeWins: 1 });
  });
});

describe('o histórico guardado', () => {
  let place: ReturnType<typeof temporary>;
  let store: Store;
  beforeEach(() => {
    place = temporary();
    store = new Store(join(place.folder, 'a.db'));
  });
  afterEach(() => {
    store.close();
    place.remove();
  });
  const save = (item: ReturnType<typeof comparison>) => {
    store.add(item);
    item.answers.forEach((one) => store.saveAnswer(one));
  };

  it('o placar bate com o que foi guardado', () => {
    save(comparison('1', [answer('a', low, 'x', { spent: spent(5) }), answer('b', claude, 'y', { spent: spent(7, 0.5) })]));
    store.setVerdict('1', { winner: 'b', note: 'Melhor' });
    const judgement = { ...claude, id: 'j', at: 1, criteria: DEFAULT_CRITERIA, order: ['b', 'a'], marks: { a: [1, 1, 1], b: [2, 2, 2] }, best: 'b', reason: '', spent: null, took: 1 };
    store.addJudgement('1', judgement);
    store.addJudgement('1', { ...judgement, id: 'j2', at: 2, best: 'a' });
    expect(store.get('1')).toMatchObject({ verdict: { winner: 'b', note: 'Melhor' }, judgements: [{ best: 'b' }, { best: 'a' }] });
    expect(scoreboard(store.list(), { kind: 'explain', joinEfforts: false })).toMatchObject([
      { modelName: 'Modelo opus', wins: 1, disputes: 1, judged: 1, judgeWins: 0, costUsd: 0.5, output: 7 },
      { modelName: 'Modelo luna', wins: 0, disputes: 1, judged: 1, judgeWins: 1, costUsd: null, output: 5 },
    ]);
    store.remove('1');
    expect(store.list()).toEqual([]);
  });

  it('acha sem ligar para acentos, e sem tratar o texto como padrão', () => {
    save(comparison('1', [answer('a', low, 'Cálculo pronto'), answer('b', claude, 'y')], { prompt: 'Revise a FUNÇÃO' }));
    save(comparison('2', [answer('c', low, '100% certo'), answer('d', claude, 'y')], { prompt: 'Outro' }));
    expect(store.search('funcao')).toEqual(['1']);
    expect(store.search('calculo')).toEqual(['1']);
    expect(store.search('100%')).toEqual(['2']);
    expect(store.search('%')).toEqual(['2']);
    expect(store.search('_')).toEqual([]);
  });

  it('depois de uma queda, o que estava rodando fica como parado', () => {
    save(comparison('1', [answer('a', low, 'Meta', { status: 'running', spent: null }), answer('b', claude, 'y')]));
    store.saveDraft({ prompt: 'rascunho', kind: 'code', attachments: [], participants: [low], criteria: [] });
    store.close();
    store = new Store(join(place.folder, 'a.db'));
    expect(store.get('1').answers.map(({ status, text }) => [status, text])).toEqual([['stopped', 'Meta'], ['done', 'y']]);
    expect(store.draft()?.prompt).toBe('rascunho');
  });
});
