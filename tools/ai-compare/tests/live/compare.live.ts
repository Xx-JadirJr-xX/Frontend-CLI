import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { CodexProvider } from '@platform/main/providers/codex';
import { isReady } from '@platform/shared/provider';
import { Runner } from '@tool/main/runner';
import { Store } from '@tool/main/store';
import { SupportFiles } from '@tool/main/support-files';
import { temporary } from '../fakes';

// These tests may themselves run inside a Claude Code session.
for (const key of Object.keys(process.env)) if (/^(CLAUDE|ANTHROPIC_BASE_URL|CODEX_COMPANION)/.test(key)) delete process.env[key];

/**
 * The cheapest model there is, against itself. The plan asks for two efforts, so one of the three
 * questions goes above `low`, to the next one.
 */
const luna = (effort: string) => ({ provider: 'codex' as const, model: 'gpt-6-luna', modelName: 'GPT-6 Luna', effort });

it('compara dois esforços do Codex real e pede uma avaliação às cegas', async (context) => {
  const codex = new CodexProvider('0.0.0', () => {});
  if (!isReady(await codex.checkEnvironment())) context.skip('CLI sem login');
  const { efforts } = (await codex.listModels()).find(({ id }) => id === 'gpt-6-luna')!;
  expect(efforts).toEqual(expect.arrayContaining(['low', 'medium']));

  // What each one did on the way, to explain a wrong answer.
  const did: string[] = [];
  const start = codex.start.bind(codex);
  codex.start = (options) =>
    start({
      ...options,
      emit(event) {
        if (event.type === 'request' || (event.type === 'item' && event.item.kind === 'tool' && event.item.status !== 'running')) did.push(`${options.settings.effort}: ${JSON.stringify(event)}`);
        options.emit(event);
      },
    });

  const place = temporary();
  const store = new Store(join(place.folder, 'a.db'));
  const files = new SupportFiles(join(place.folder, 'attachments'));
  const streamed = new Set<string>();
  const runner = new Runner({ providers: { codex, claude: codex }, store, folder: join(place.folder, 'work'), broadcast: (event) => event.type === 'answer-text' && streamed.add(event.answer) });
  const free = () => expect.poll(() => runner.current(), { timeout: 180_000, interval: 200 }).toBe(null);
  try {
    writeFileSync(join(place.folder, 'precos.csv'), 'uf;valor\nSP;17\nRJ;25\n');
    const { id } = await runner.start({ prompt: 'Abra o arquivo anexado com um comando no terminal antes de responder. Quanto custam SP e RJ juntos? Responda em uma frase curta.', kind: 'other', attachments: [await files.addFile(join(place.folder, 'precos.csv'))], participants: [luna('low'), luna('medium')] });
    await free();
    const { answers } = store.get(id);
    for (const answer of answers) {
      expect(answer, JSON.stringify(answer)).toMatchObject({ status: 'done', error: null, spent: { costUsd: null } });
      expect(answer.text, did.join('\n')).toContain('42');
      expect(answer.spent!.output).toBeGreaterThan(0);
      expect(answer.firstWord).toBeLessThanOrEqual(answer.took!);
    }
    expect(streamed.size).toBe(2);

    await runner.judge(id, { ...luna('low'), criteria: ['Correção', 'Concisão'] });
    const [judgement] = store.get(id).judgements;
    expect(judgement!.order.toSorted()).toEqual(answers.map((answer) => answer.id).sort());
    for (const answer of answers) expect(judgement!.marks[answer.id]).toHaveLength(2);
    expect(judgement!.reason).not.toBe('');
  } finally {
    await runner.dispose();
    store.close();
    codex.dispose();
    await new Promise((resolve) => setTimeout(resolve, 1000));
    place.remove();
  }
});
