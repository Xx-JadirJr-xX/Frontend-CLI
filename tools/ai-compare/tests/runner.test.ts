import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Comparison, Participant } from '@tool/shared/comparison';
import type { AiCompareEvent } from '@tool/shared/ipc';
import { Runner } from '@tool/main/runner';
import { Store } from '@tool/main/store';
import { SupportFiles } from '@tool/main/support-files';
import { fakeProvider, participant, say, temporary, type Asked } from './fakes';

const [quick, broken, slow, claude] = [participant('codex', 'rapido', 'low'), participant('codex', 'falho'), participant('codex', 'lento'), participant('claude', 'c')];
const opinion = '```json\n{"notas":{"A":[9,8],"B":[4,5]},"melhor":"A","motivo":"A está certa."}\n```';

let place: ReturnType<typeof temporary>;
let store: Store;
let files: SupportFiles;
let runner: Runner;
let events: AiCompareEvent[];
let judgeSays: string;
let finished: string[];
let codex: ReturnType<typeof fakeProvider>;

const play = (asked: Asked) => {
  const { model } = asked.options.settings;
  if (asked.prompt.startsWith('Você é o avaliador')) return say(asked, judgeSays);
  if (model === 'falho') {
    asked.emit({ type: 'text', id: 'a', delta: 'Comecei e' });
    asked.emit({ type: 'item', item: { kind: 'notice', id: 'n', tone: 'error', text: 'Limite atingido' } });
    return asked.emit({ type: 'turn-ended' });
  }
  if (model === 'lento') return asked.emit({ type: 'text', id: 'a', delta: 'Metade' });
  return say(asked, `Resposta de ${model}`, 20);
};

beforeEach(() => {
  place = temporary();
  store = new Store(join(place.folder, 'a.db'));
  files = new SupportFiles(join(place.folder, 'attachments'));
  events = [];
  finished = [];
  judgeSays = opinion;
  codex = fakeProvider('codex', play);
  runner = new Runner({ providers: { codex: codex.provider, claude: fakeProvider('claude', (asked) => say(asked, 'Sou o Claude', 30, 0.01)).provider }, store, folder: join(place.folder, 'work'), broadcast: (event) => events.push(event), onFinished: (_, text) => finished.push(text), saveEvery: 50 });
});
afterEach(async () => {
  await runner.dispose();
  store.close();
  place.remove();
});

const start = (participants: Participant[], attachments: Comparison['attachments'] = []) => runner.start({ prompt: 'Explique', kind: 'explain', attachments, participants });
const free = () => expect.poll(() => runner.current(), { interval: 5 }).toBe(null);
const states = (id: string) => store.get(id).answers.map(({ status }) => status);

describe('rodar uma comparação', () => {
  it('uma falha e uma parada não derrubam as outras', async () => {
    const { id, answers } = await start([quick, broken, slow, claude]);
    expect(answers.map(({ status }) => status)).toEqual(['running', 'running', 'running', 'running']);
    await expect.poll(() => runner.get(id).answers.map(({ status }) => status), { interval: 5 }).toEqual(['done', 'failed', 'running', 'done']);
    await expect.poll(() => runner.get(id).answers[2]!.text).toBe('Metade');
    runner.stop(answers[2]!.id);
    await free();
    const [first, second, third, fourth] = store.get(id).answers;
    expect(first).toMatchObject({ status: 'done', text: 'Resposta de rapido', spent: { input: 1000, cached: 100, output: 20, costUsd: null } });
    expect(first!.firstWord).toBeLessThanOrEqual(first!.took!);
    // Cut by an error, it is not taken for a whole answer.
    expect(second).toMatchObject({ status: 'failed', text: 'Comecei e', error: 'Limite atingido', spent: null });
    expect(third).toMatchObject({ status: 'stopped', text: 'Metade', spent: null });
    expect(fourth).toMatchObject({ status: 'done', spent: { costUsd: 0.01 } });
    expect(finished).toEqual(['2 respostas completas']);
  });

  it('cada participante tem uma pasta só dele, com cópias dos arquivos, e não altera nada', async () => {
    const original = join(place.folder, 'dados.csv');
    writeFileSync(original, 'a;b');
    const added = await files.addFile(original);
    writeFileSync(original, 'mudou depois');
    const { id } = await start([quick, participant('codex', 'outro')], [added]);
    await free();
    const [one, two] = codex.asked;
    expect(one!.options.cwd).not.toBe(two!.options.cwd);
    expect(one!.options.settings).toEqual({ model: 'rapido', effort: 'low', permission: 'ask' });
    for (const { options, attachments } of [one!, two!]) {
      expect(attachments[0]!.path).toBe(join(options.cwd, 'dados.csv'));
      expect(readFileSync(attachments[0]!.path, 'utf8')).toBe('a;b');
    }
    writeFileSync(join(one!.options.cwd, 'sobra.txt'), 'de antes');
    await start([quick, slow]);
    expect(readdirSync(one!.options.cwd)).toEqual([]);
    runner.stop(null);
    await free();
    expect(store.get(id).attachments).toEqual([added]);
  });

  it('conta o texto aos pedaços, que somados dão a resposta', async () => {
    const { id } = await start([slow, quick]);
    await expect.poll(() => events.some(({ type }) => type === 'answer-text')).toBe(true);
    const asked = codex.asked.find(({ options }) => options.settings.model === 'lento')!;
    asked.emit({ type: 'text', id: 'a', delta: ' e o resto' });
    await expect.poll(() => runner.get(id).answers[0]!.text).toBe('Metade e o resto');
    await expect.poll(() => events.filter((event) => event.type === 'answer-text' && event.answer === runner.get(id).answers[0]!.id).length).toBe(2);
    const built = events.reduce((text, event) => (event.type === 'answer-text' && event.answer === runner.get(id).answers[0]!.id ? text.slice(0, event.from) + event.text : text), '');
    expect(built).toBe('Metade e o resto');
  });

  it('não começa duas ao mesmo tempo, nem quando os pedidos chegam juntos', async () => {
    const [first, second] = await Promise.allSettled([start([slow, quick]), start([slow, quick])]);
    expect(first!.status).toBe('fulfilled');
    expect(second).toMatchObject({ status: 'rejected', reason: { message: expect.stringContaining('em andamento') } });
    expect(store.list()).toHaveLength(1);
  });

  it('tenta de novo só quem não terminou, e só antes de avaliar', async () => {
    const { id, answers } = await start([quick, slow, claude]);
    await expect.poll(() => runner.get(id).answers[1]!.text).toBe('Metade');
    runner.stop(null);
    await free();
    expect(states(id)).toEqual(['done', 'stopped', 'done']);
    await expect(runner.retry(id, answers[0]!.id)).rejects.toThrow('falhou ou foi parada');
    await runner.retry(id, answers[1]!.id);
    expect(runner.get(id).answers[1]).toMatchObject({ status: 'running', text: '' });
    runner.stop(null);
    await free();
    runner.setVerdict(id, { winner: answers[0]!.id, note: '' });
    await expect(runner.retry(id, answers[1]!.id)).rejects.toThrow('já foi avaliada');
  });

  it('guarda o que chegou mesmo que nada mais chegue', async () => {
    const { id } = await start([slow, quick]);
    await expect.poll(() => store.get(id).answers[0]).toMatchObject({ status: 'running', text: 'Metade' });
  });

  it('sair guarda o que chegou', async () => {
    const { id } = await start([slow, quick]);
    await expect.poll(() => runner.get(id).answers[0]!.text).toBe('Metade');
    await runner.dispose();
    expect(store.get(id).answers[0]).toMatchObject({ status: 'stopped', text: 'Metade' });
  });
});

describe('o voto', () => {
  it('só escolhe entre respostas completas', async () => {
    const { id, answers } = await start([quick, broken, claude]);
    await free();
    expect(() => runner.setVerdict(id, { winner: answers[1]!.id, note: '' })).toThrow('completa');
    expect(() => runner.setVerdict(id, { winner: 'de fora', note: '' })).toThrow('completa');
    runner.setVerdict(id, { winner: answers[2]!.id, note: 'Mais direta' });
    expect(store.get(id).verdict).toEqual({ winner: answers[2]!.id, note: 'Mais direta' });
    const early = await start([quick, slow, claude]);
    await expect.poll(() => runner.get(early.id).answers.map(({ status }) => status)).toEqual(['done', 'running', 'done']);
    // Whoever is still answering would lose without being read.
    expect(() => runner.setVerdict(early.id, { winner: early.answers[0]!.id, note: '' })).toThrow('todos precisam ter terminado');
    runner.stop(null);
    await free();
    const alone = await start([quick, broken]);
    await free();
    expect(() => runner.setVerdict(alone.id, { winner: 'tie', note: '' })).toThrow('duas respostas');
    // The note does not depend on a choice.
    runner.setVerdict(alone.id, { winner: null, note: 'Rever' });
  });
});

describe('o julgamento às cegas', () => {
  const request = { ...participant('codex', 'juiz'), criteria: ['Correção', 'Clareza'] };

  it('guarda as notas de quem escreveu, e não da letra', async () => {
    const { id } = await start([quick, broken, claude]);
    await free();
    await runner.judge(id, request);
    const { answers, judgements } = store.get(id);
    const [judgement] = judgements;
    const { prompt, options } = codex.asked.at(-1)!;
    // Whoever was shown as A has the marks of A.
    const shown = answers.find((answer) => answer.id === judgement!.order[0])!;
    expect(prompt).toMatch(new RegExp(`<resposta A \\w+>\n${shown.provider === 'claude' ? 'Sou o \\[nome oculto\\]' : 'Resposta de \\[nome oculto\\]'}\n`));
    expect(prompt).not.toMatch(/claude/i);
    expect(judgement).toMatchObject({ best: shown.id, reason: 'A está certa.', criteria: ['Correção', 'Clareza'] });
    expect(judgement!.marks[shown.id]).toEqual([9, 8]);
    expect(judgement!.order).toHaveLength(2);
    expect(options.cwd).toMatch(/juiz$/);
    expect(store.list()[0]!.judged).toBe(shown.id);
  });

  it('não guarda nada quando a IA foge do formato', async () => {
    const { id } = await start([quick, claude]);
    await free();
    judgeSays = 'Gostei mais da primeira.';
    await expect(runner.judge(id, request)).rejects.toThrow('Gostei mais da primeira.');
    expect(store.get(id).judgements).toEqual([]);
    expect(runner.current()).toBe(null);
  });

  it('precisa de duas respostas completas', async () => {
    const { id } = await start([quick, broken]);
    await free();
    await expect(runner.judge(id, request)).rejects.toThrow('duas respostas');
  });
});

describe('os arquivos de apoio', () => {
  it('ficam enquanto alguém precisa deles', async () => {
    writeFileSync(join(place.folder, 'nota.txt'), 'x');
    const [used, loose] = [await files.addFile(join(place.folder, 'nota.txt')), await files.addFile(join(place.folder, 'nota.txt'))];
    const { id } = await start([quick, claude], [used]);
    await free();
    await files.clean(store.filesInUse());
    expect([existsSync(used.path), existsSync(loose.path)]).toEqual([true, false]);
    await files.remove(runner.remove(id), store.filesInUse());
    expect(existsSync(used.path)).toBe(false);
    expect(() => files.get([used.id])).toThrow('não está mais disponível');
    await expect(files.addFile(place.folder)).rejects.toThrow('pasta');
  });
});
