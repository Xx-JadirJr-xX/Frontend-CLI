import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Options } from '@tool/shared/ipc';
import { decide, type Commands, type Review } from '@tool/shared/review';
import { ReviewService, type ServiceTools } from '../src/main/service';
import type { DriverSetup } from '../src/main/run/driver';
import { ReviewStore } from '../src/main/store';

const root = mkdtempSync(join(tmpdir(), 'pr-reviewer-servico-'));
const source = join(root, 'repo');
const git = (...args: string[]) => execFileSync('git', ['-c', 'user.name=T', '-c', 'user.email=t@example.com', '-c', 'core.autocrlf=false', ...args], { cwd: source, stdio: 'pipe' }).toString();
beforeAll(() => {
  execFileSync('git', ['init', '-q', '-b', 'main', source]);
  writeFileSync(join(source, 'a.txt'), '1\n');
  git('add', '-A');
  git('commit', '-qm', 'Base');
  git('switch', '-qc', 'mudanca');
  writeFileSync(join(source, 'a.txt'), '2\nção\n');
  git('commit', '-qam', 'Muda a');
});
afterAll(() => rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));

type Asked = { who: string; prompt: string; scene?: Parameters<ServiceTools['ask']>[2]['scene']; signal: AbortSignal };
type Answer = (asked: Asked) => unknown;
const kindOf = (prompt: string) =>
  prompt.includes('Entenda este PR') ? 'understand'
  : prompt.includes('Descubra os comandos') ? 'commands'
  : prompt.includes('só a lente “Lógica”') ? 'logic'
  : prompt.includes('só a lente') ? 'lens'
  : prompt.includes('Verifique estes achados') ? 'verify'
  : /Crie até \d+ cenários/.test(prompt) ? 'scenarios'
  : prompt.includes('Execute o cenário') ? 'execute'
  : 'design';

const COMMANDS: Commands = { folder: '.', install: '', build: 'echo compilou', test: '', run: 'app.exe --d={dados}', notes: '' };
const step = (title: string, priority: string) => ({ title, category: 'smoke', priority, kind: 'ui', before: '', steps: ['1. Abrir'], expected: 'abre', why: '' });
const RESULT = { status: 'passed', observed: 'o', steps: [{ step: 1, status: 'passed', note: '' }], problems: [] };
const usual: Answer = async ({ prompt, scene }) => {
  switch (kindOf(prompt)) {
    case 'understand': return { summary: 's', impact: 'high', behaviors: [], screens: [], risks: [] };
    case 'commands': return COMMANDS;
    case 'logic': return { findings: [{ severity: 'high', title: 'Quebra', file: 'a.txt', line: 1, scenario: 'f', evidence: 'e', fix: 'r' }], unreviewed: [] };
    case 'lens': return { findings: [], unreviewed: [] };
    case 'verify': return { results: [{ id: 'A01', verdict: 'confirmed', severity: 'medium', reason: 'ok', duplicate_of: '' }] };
    case 'scenarios': return { scenarios: [step('Abre', 'high'), step('Outro', 'low')] };
    case 'design': return { items: [{ area: 'ux', criterion: 'c', status: 'ok', severity: 'low', note: '', fix: '', pictures: ['../../x.png', 'visual-09-nada.png'] }] };
    default:
      // The second scenario "forgets" the proof.
      if (prompt.includes('"title": "Abre"')) {
        await scene!.act('ui_screenshot', { nome: 'tela' });
        await scene!.act('scenario_step', { passo: 1, status: 'passed', observado: 'abriu' });
      }
      return RESULT;
  }
};

let count = 0;
/** One whole review, with Git and commands that are real, and AIs and an application that are not. */
async function play({ answer = usual, ais = ['codex'], approve = (commands) => commands, options = {}, disturbed = () => false, canDrive = true }: { answer?: Answer; ais?: ('codex' | 'claude')[]; approve?: (commands: Commands, saved: boolean) => Commands | null | 'stop'; options?: Partial<Options>; disturbed?: () => boolean; canDrive?: boolean } = {}, data = join(root, `d${(count += 1)}`)) {
  const asked: Asked[] = [];
  const opened: DriverSetup[] = [];
  const { promise, resolve } = Promise.withResolvers<Review>();
  let answered = false;
  const work = join(data, 'work');
  const service: ReviewService = new ReviewService({
    store: new ReviewStore(data),
    clones: join(data, 'clones'),
    work,
    canDrive,
    async ask({ provider }, prompt, { scene }, signal) {
      const one = { who: provider, prompt, signal, ...(scene && { scene }) };
      asked.push(one);
      const said = await answer(one);
      signal.throwIfAborted();
      return typeof said === 'string' ? said : `\`\`\`json\n${JSON.stringify(said)}\n\`\`\``;
    },
    open(setup) {
      opened.push(setup);
      let shots = 0;
      return {
        get disturbed() {
          return disturbed();
        },
        ask: async (what) => {
          if (what === 'ui_screenshot') writeFileSync(join(setup.pictures, `${setup.prefix}0${(shots += 1)}-tela.png`), 'x');
          return [{ type: 'text', text: 'certo' }];
        },
        close: async () => {},
      };
    },
    changed(review) {
      if (review.endedAt) return resolve(review);
      if (!review.asking || answered) return;
      answered = true;
      const said = approve(review.asking.commands, review.asking.saved);
      queueMicrotask(() => (said === 'stop' ? void service.stop() : service.answer(review.id, said)));
    },
  });
  await service.start({ kind: 'local', path: source, base: 'main', head: 'mudanca' }, { ais: ais.map((provider) => ({ provider, model: null, effort: null })), deep: false, run: true, scenarios: 12, answerLimit: 20, commandLimit: 20, ...options });
  const review = await promise;
  return { review, asked, opened, service, data, work, verdict: decide(review)!.verdict };
}

describe.concurrent('revisão inteira', () => {
  it('lê, confere com a outra IA, compila, testa e dá o veredito', async () => {
    const { review, asked, opened, service, work, data, verdict } = await play({ ais: ['claude', 'codex'] });
    expect(Object.values(review.stages).map(({ status }) => status)).toEqual(Array(8).fill('done'));
    expect(review.findings).toMatchObject([{ by: 'Claude', checkedBy: 'Codex', severity: 'medium', status: 'confirmed' }]);
    const [first, second] = review.scenarios;
    expect(first).toMatchObject({ status: 'passed', pictures: ['c01-01-tela.png'], steps: [{ text: 'Abrir', note: 'abriu' }] });
    expect(second).toMatchObject({ status: 'untested', by: 'Codex' });
    expect(review.design[0]!.pictures).toEqual([]);
    expect(verdict).toBe('comments');
    expect(review.by.sort()).toEqual(['Claude', 'Codex']);
    expect(asked[0]!.prompt).toContain('ção');
    // Who reads the code cannot reach the application.
    expect(asked.filter(({ scene }) => scene).map(({ prompt }) => kindOf(prompt))).toEqual(['execute', 'execute', 'design']);
    expect(opened[0]!.run).not.toContain('{dados}');
    // An application that gets its folder keeps nothing in Roaming, and who prepares its data has to know.
    expect(asked.find(({ prompt }) => kindOf(prompt) === 'execute')!.prompt).toContain('app.exe --d={dados}');
    // Nothing is left but the review, and the folder of the user is as it was.
    expect(readdirSync(work)).toEqual([]);
    expect(git('status', '--short')).toBe('');
    expect(git('worktree', 'list').trim().split('\n')).toHaveLength(1);
    expect(await service.open(review.id)).toEqual(review);
    // The next time, the same commands are suggested, and asked about again.
    let suggested: boolean | null = null;
    const again = await play({ approve: (commands, saved) => ((suggested = saved), commands) }, data);
    expect(suggested).toBe(true);
    expect(again.asked.some(({ prompt }) => kindOf(prompt) === 'commands')).toBe(false);
  }, 60_000);

  it('sem a sua permissão, nada é executado', async () => {
    const { review, asked, opened, verdict } = await play({ approve: () => null });
    expect(review.runs).toEqual([]);
    expect(opened).toEqual([]);
    expect(asked.some(({ scene }) => scene)).toBe(false);
    expect(review.scenarios.map(({ status, steps }) => [status, steps[0]!.status])).toEqual([['untested', 'untested'], ['untested', 'untested']]);
    expect(verdict).toBe('inconclusive');
  }, 60_000);

  it('só no código, nem pergunta pelos comandos', async () => {
    const { review, asked } = await play({ options: { run: false }, approve: () => 'stop' });
    expect(asked.some(({ prompt }) => kindOf(prompt) === 'commands')).toBe(false);
    expect(review.stages.build.status).toBe('skipped');
  }, 60_000);

  it('o que não compila bloqueia os cenários e reprova', async () => {
    const { review, verdict } = await play({ approve: (commands) => ({ ...commands, build: 'exit 3' }) });
    expect(review.runs).toMatchObject([{ name: 'build', ok: false, code: 3 }]);
    expect(review.scenarios.map(({ status }) => status)).toEqual(['blocked', 'blocked']);
    expect(verdict).toBe('reject');
  }, 60_000);

  it('uma pasta de fora da PR não roda nada', async () => {
    const { review, verdict } = await play({ approve: (commands) => ({ ...commands, folder: '../..' }) });
    expect(review.runs).toEqual([]);
    expect(review.stages.build).toMatchObject({ status: 'failed', detail: expect.stringContaining('fora do código') });
    expect(verdict).toBe('inconclusive');
  }, 60_000);

  it('fora do Windows, compila e não testa a tela', async () => {
    const { review, opened, verdict } = await play({ canDrive: false });
    expect(review.runs).toMatchObject([{ ok: true }]);
    expect(opened).toEqual([]);
    expect(verdict).toBe('inconclusive');
  }, 60_000);
});

describe.concurrent('quando algo dá errado', () => {
  it('a outra IA assume o lugar da que falhou', async () => {
    const { review } = await play({ ais: ['claude', 'codex'], answer: (asked) => { if (asked.who === 'claude') throw new Error('limite de uso'); return usual(asked); } });
    expect(review.by).toEqual(['Codex']);
    expect(review.scenarios[0]!.status).toBe('passed');
  }, 60_000);

  it('com todas falhando, nunca aprova', async () => {
    const { review, verdict } = await play({ answer: () => { throw new Error('fora do ar'); } });
    expect(verdict).toBe('inconclusive');
    expect(JSON.stringify(review)).toContain('fora do ar');
  }, 60_000);

  it('interrompida, guarda o que já tinha e não aprova', async () => {
    const { review, work, service, verdict } = await play({ approve: () => 'stop' });
    expect(verdict).toBe('inconclusive');
    expect(review.gaps[0]).toContain('interrompida');
    expect(review.asking).toBeNull();
    expect(existsSync(work) ? readdirSync(work) : []).toEqual([]);
    expect(service.isRunning(review.id)).toBe(false);
  }, 60_000);

  it.each([[1, 'passed', 2], [2, 'blocked', 2], [0, 'failed', 1]])('com %i interferências, o cenário termina em %s', async (spoiled, expected, runs) => {
    let tries = 0;
    let now = false;
    const { review } = await play({
      disturbed: () => now,
      answer: async (asked) => {
        if (!asked.prompt.includes('"title": "Abre"') || kindOf(asked.prompt) !== 'execute') return usual(asked);
        tries += 1;
        now = tries <= spoiled;
        if (spoiled > 0 && !now) return usual(asked);
        await asked.scene!.act('app_launch', {});
        return { ...RESULT, status: 'failed', steps: [{ step: 1, status: 'failed', note: '' }] };
      },
    });
    expect(review.scenarios[0]!.status).toBe(expected);
    expect(tries).toBe(runs);
  }, 60_000);

  it('um teste instável não conta como falha, e é contado', async () => {
    const test = process.platform === 'win32' ? 'if exist x.tmp (exit 0) else (echo.>x.tmp & exit 1)' : '[ -e x.tmp ] || { touch x.tmp; exit 1; }';
    const [flaky, broken] = await Promise.all([test, 'exit 1'].map((command) => play({ approve: (commands) => ({ ...commands, test: command }) }))) as [Awaited<ReturnType<typeof play>>, Awaited<ReturnType<typeof play>>];
    expect(flaky.review.runs.at(-1)).toMatchObject({ name: 'test', ok: true, log: 'test-2.log' });
    expect(flaky.review.notes[0]).toContain('instáveis');
    expect(broken.review.runs.at(-1)).toMatchObject({ name: 'test', ok: false });
    expect(broken.review.notes).toEqual([]);
  }, 60_000);

  it('uma revisão de quando o programa caiu aparece como interrompida', async () => {
    const { review, data } = await play({ options: { run: false } });
    const store = new ReviewStore(data);
    await store.write({ ...review, endedAt: null, stages: { ...review.stages, code: { status: 'running', detail: '' } } });
    const other = new ReviewService({ store } as unknown as ServiceTools);
    const [found] = await other.list();
    expect(found!.stages.code.status).toBe('skipped');
    expect(decide(found!)!.verdict).toBe('inconclusive');
    expect(found!.gaps[0]).toContain('programa foi fechado');
  }, 60_000);
});
