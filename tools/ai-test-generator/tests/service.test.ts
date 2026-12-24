import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { AgentProvider, StartOptions } from '@platform/main/providers/types';
import { Service } from '@tool/main/service';
import { Store } from '@tool/main/store';
import type { GenerateOptions, ToolEvent } from '@tool/shared/suite';
import { folderWith, put, repositoryWith, scenarioWith } from './helpers';

type Reply = string | Error | ((prompt: string) => string | Promise<string>);

const stores: Store[] = [];
afterEach(() => stores.splice(0).forEach((store) => store.close()));

/** The tool with an AI that answers what it is told to, one reply for each question. */
function setup(...replies: Reply[]) {
  const asked: { prompt: string; permission: string }[] = [];
  const provider = {
    async start({ emit, settings }: StartOptions) {
      return {
        async send(prompt: string) {
          asked.push({ prompt, permission: settings.permission });
          const reply = replies.shift() ?? new Error('sem resposta');
          setTimeout(async () => {
            const text = typeof reply === 'function' ? await reply(prompt) : reply;
            emit({ type: 'item', item: text instanceof Error ? { kind: 'notice', id: 'n', tone: 'error', text: text.message } : { kind: 'assistant', id: 'a', text } });
            emit({ type: 'turn-ended' });
          }, 0);
        },
        answer() {}, async interrupt() {}, async updateSettings() {}, async close() {},
      };
    },
  } as unknown as AgentProvider;
  const events: ToolEvent[] = [];
  const store = new Store(join(folderWith(), 'dados.db'));
  stores.push(store);
  const service = new Service({ store, providers: { claude: provider, codex: provider }, broadcast: (event) => events.push(event) });
  /** Until nothing is under way, and says how it went. */
  const settle = async () => {
    while (service.jobs.state().jobs.length) await new Promise((done) => setTimeout(done, 10));
    return service.jobs.state().reports[0]?.report ?? null;
  };
  return { store, service, asked, events, settle };
}

const ai = { provider: 'codex' as const, model: null, effort: null };
const options: GenerateOptions = { kinds: [], amount: 10, request: '' };
const cenario = (titulo: string, more = {}) => ({ titulo, tipo: 'happy', prioridade: 'high', preparacao: [], passos: ['Somar'], esperado: '3', origem: [{ arquivo: 'src/soma.js', linha: 1, trecho: 'export const soma' }], ...more });
const json = (value: unknown) => JSON.stringify(value);
const PROJECT = {
  'package.json': json({ type: 'module', scripts: { test: 'node --test' } }),
  'src/soma.js': 'export const soma = (a, b) => a + b;\n',
  'tests/outro.test.js': "import test from 'node:test';\ntest('outro', () => {});\n",
};

describe('gerar cenários', () => {
  it('manda o arquivo com linhas, só para leitura, e guarda o que volta', async () => {
    const { service, asked, settle } = setup(json({ cenarios: [cenario('Soma positivos'), cenario('Soma negativos', { origem: [{ arquivo: 'src/sumiu.js', linha: 3 }] })] }));
    const cwd = folderWith(PROJECT);
    const id = service.createSuite(cwd, 'Soma', { kind: 'files', files: ['src/soma.js'] });
    service.generate(id, ai, options);
    expect(await settle()).toMatchObject({ tone: 'info', text: '2 cenários novos.' });
    expect(asked[0]!.permission).toBe('plan');
    expect(asked[0]!.prompt).toContain('1| export const soma');
    const { scenarios } = await service.suite(id);
    expect(scenarios.map(({ number, title, review, origin }) => [number, title, review, origin])).toEqual([[1, 'Soma positivos', 'new', 'ai'], [2, 'Soma negativos', 'new', 'ai']]);
    // What points nowhere is marked, not hidden.
    expect(scenarios.map(({ references }) => references[0]!.state)).toEqual(['found', 'no-file']);
  });

  it('pedir mais soma, sem repetir', async () => {
    const { service, asked, settle } = setup(json({ cenarios: [cenario('Soma positivos')] }), json({ cenarios: [cenario('soma os positivos'), cenario('Recusa texto', { tipo: 'error' })] }));
    const id = service.createSuite(folderWith(PROJECT), 'Soma', { kind: 'files', files: ['src/soma.js'] });
    service.generate(id, ai, options);
    await settle();
    service.generate(id, ai, { ...options, request: 'mais casos de erro' });
    expect(await settle()).toMatchObject({ text: '1 cenário novo. 1 repetido ficou de fora.' });
    expect(asked[1]!.prompt).toMatch(/Pedido do usuário: mais casos de erro[\s\S]*- CT-1: Soma positivos/);
    expect((await service.suite(id)).scenarios.map(({ title }) => title)).toEqual(['Soma positivos', 'Recusa texto']);
  });

  it('pede uma correção, uma vez, e então aproveita o que der', async () => {
    const { service, asked, settle } = setup('Claro, vou pensar.', json({ cenarios: [cenario('Soma'), { titulo: 'pela metade' }] }));
    const id = service.createSuite(folderWith(PROJECT), 'Soma', { kind: 'files', files: ['src/soma.js'] });
    service.generate(id, ai, options);
    expect(await settle()).toMatchObject({ tone: 'info', text: '1 cenário novo. 1 veio incompleto e foi descartado.' });
    expect(asked).toHaveLength(2);
    expect(asked[1]!.prompt).toContain('Claro, vou pensar.');
  });

  it('uma correção pior não estraga o que já servia', async () => {
    for (const second of ['{"cenarios": []}', 'não sei', new Error('Limite atingido')]) {
      const { service, settle } = setup(json({ cenarios: [cenario('Soma'), {}] }), second);
      const id = service.createSuite(folderWith(PROJECT), 'Soma', { kind: 'files', files: ['src/soma.js'] });
      service.generate(id, ai, options);
      expect(await settle()).toMatchObject({ tone: 'info' });
      expect((await service.suite(id)).scenarios).toHaveLength(1);
    }
  });

  it('uma resposta sem uso não toca nos cenários que existem, e fica à vista', async () => {
    const { service, settle, store } = setup('nada', 'nada de novo');
    const id = service.createSuite(folderWith(PROJECT), 'Soma', { kind: 'files', files: ['src/soma.js'] });
    store.addScenarios(id, [scenarioWith()], 'user', 'accepted');
    service.generate(id, ai, options);
    expect(await settle()).toMatchObject({ tone: 'error', answer: 'nada de novo', text: expect.stringContaining('fora do formato') });
    expect((await service.suite(id)).scenarios).toMatchObject([{ title: 'Soma dois números', review: 'accepted' }]);
  });

  it('parar não acrescenta nada, e outro pedido espera', async () => {
    const { service, settle } = setup(() => new Promise(() => {}));
    const id = service.createSuite(folderWith(PROJECT), 'Soma', { kind: 'files', files: ['src/soma.js'] });
    service.generate(id, ai, options);
    expect(() => service.generate(id, ai, options)).toThrow('Espere');
    await service.jobs.stop(id);
    expect(await settle()).toEqual({ tone: 'info', text: 'Interrompido.', answer: null });
    expect((await service.suite(id)).scenarios).toEqual([]);
  });

  it('das alterações, manda a comparação sem os arquivos com chaves', async () => {
    const { service, asked, settle } = setup(json({ cenarios: [] }));
    const cwd = repositoryWith(PROJECT);
    put(cwd, 'src/soma.js', 'export const soma = (a, b) => a - b;\n');
    put(cwd, '.env', 'SENHA=abc');
    const id = service.createSuite(cwd, 'Mudanças', { kind: 'changes', files: ['src/soma.js', '.env'] });
    service.generate(id, ai, options);
    expect(await settle()).toMatchObject({ text: 'A IA não encontrou outros cenários.' });
    expect(asked[0]!.prompt).toMatch(/-export const soma = \(a, b\) => a \+ b;/);
    expect(asked[0]!.prompt).not.toContain('SENHA');
  });

  it('de uma descrição, confere o requisito citado', async () => {
    const { service, settle } = setup(json({ cenarios: [cenario('a', { origem: [{ arquivo: null, trecho: 'grátis acima de R$ 100' }] }), cenario('b', { origem: [{ arquivo: null, trecho: 'grátis no Natal' }] })] }));
    const id = service.createSuite(folderWith(), 'Frete', { kind: 'description', text: 'O frete é grátis acima\nde R$ 100.', source: null });
    service.generate(id, ai, options);
    await settle();
    expect((await service.suite(id)).scenarios.map(({ references }) => references[0]!.state)).toEqual(['found', 'no-requirement']);
  });
});

describe('automatizar', () => {
  const TEST = "import test from 'node:test';\nimport assert from 'node:assert';\nimport { soma } from '../src/soma.js';\ntest('CT-1 soma positivos', () => assert.equal(soma(1, 2), 3));\ntest('CT-2 soma errada', () => assert.equal(soma(1, 2), 4, 'conta errada'));\n";
  const start = async (...replies: Reply[]) => {
    const tool = setup(...replies);
    const cwd = folderWith(PROJECT);
    const id = tool.service.createSuite(cwd, 'Soma', { kind: 'files', files: ['src/soma.js'] });
    const ids = tool.store.addScenarios(id, [scenarioWith({ title: 'um' }), scenarioWith({ title: 'dois' }), scenarioWith({ title: 'três' })], 'user', 'accepted');
    tool.service.automate(id, ai, ids, '');
    const report = await tool.settle();
    return { ...tool, cwd, id, report, proposal: async () => (await tool.service.suite(id)).proposal };
  };

  it('mostra antes, grava o que for escolhido, roda e liga o resultado a cada cenário', async () => {
    const { service, asked, cwd, id, proposal, settle, store } = await start(json({ arquivos: [{ caminho: 'tests/soma.test.js', conteudo: TEST }, { caminho: 'tests/extra.test.js', conteudo: '// CT-3' }], observacoes: 'nota' }));
    expect(asked[0]!.prompt).toMatch(/node:test[\s\S]*"codigo":"CT-1"[\s\S]*tests\/outro\.test\.js/);
    expect(existsSync(join(cwd, 'tests/soma.test.js'))).toBe(false);
    expect(await proposal()).toMatchObject({ numbers: [1, 2, 3], notes: 'nota', files: [{ path: 'tests/soma.test.js', original: null, problem: null }, {}] });

    expect(service.writeProposal(id, ['tests/soma.test.js'])).toEqual(['tests/soma.test.js']);
    expect(readFileSync(join(cwd, 'tests/soma.test.js'), 'utf8')).toBe(TEST);
    // What was not chosen is still waiting.
    expect((await proposal())!.files.map(({ path }) => path)).toEqual(['tests/extra.test.js']);
    expect(store.scenarios(id).map(({ tests }) => tests)).toEqual([['tests/soma.test.js'], ['tests/soma.test.js'], []]);

    const { framework } = await service.project(cwd);
    const { command, folder } = service.prepareRun(id, framework!.command, true);
    expect(command).toMatch(/["']tests\/soma\.test\.js["']$/);
    service.run(id, command, folder);
    await settle();
    const { scenarios, runs } = await service.suite(id);
    expect(scenarios.map(({ result }) => result?.outcome ?? null)).toEqual(['passed', 'failed', null]);
    expect(scenarios[1]!.result!.message).toContain('conta errada');
    expect(runs).toMatchObject([{ code: 1, tests: [{ numbers: [1] }, { numbers: [2] }] }]);
    expect((await service.project(cwd)).suites).toMatchObject([{ scenarios: 3, accepted: 3, automated: 2, failed: 1 }]);
  });

  it('não promete rodar só alguns testes com um comando que roda todos', async () => {
    const { service, id } = await start('{}', '{}');
    expect(() => service.prepareRun(id, 'mvn test', true)).toThrow('todos os testes');
    expect(service.prepareRun(id, 'mvn test', false).command).toBe('mvn test');
  });

  it('marca o que não pode ser gravado', async () => {
    const { service, id, cwd, proposal } = await start(json({ arquivos: [{ caminho: '../fora.test.js', conteudo: 'x' }, { caminho: 'src/soma.js', conteudo: 'x' }, { caminho: 'tests\\ok.test.js', conteudo: 'x' }] }));
    expect((await proposal())!.files.map(({ path, problem }) => [path, problem !== null])).toEqual([['../fora.test.js', true], ['src/soma.js', true], ['tests/ok.test.js', false]]);
    expect(() => service.writeProposal(id, ['tests/ok.test.js', 'src/soma.js'])).toThrow('não é um teste');
    expect(existsSync(join(cwd, 'tests/ok.test.js'))).toBe(false);
  });

  it('não grava por cima do que mudou, e mostra de novo a diferença', async () => {
    const { service, id, cwd, proposal } = await start(json({ arquivos: [{ caminho: 'tests/a.test.js', conteudo: 'a' }, { caminho: 'tests/outro.test.js', conteudo: 'da IA\nfim' }] }));
    put(cwd, 'tests/outro.test.js', 'do usuário\r\n');
    service.editProposal(id, 'tests/outro.test.js', 'ajustado\nfim');
    expect(() => service.writeProposal(id, ['tests/a.test.js', 'tests/outro.test.js'])).toThrow(/mudou no disco.*Antes disso, foi gravado: tests\/a\.test\.js/);
    expect(readFileSync(join(cwd, 'tests/outro.test.js'), 'utf8')).toBe('do usuário\r\n');
    service.refreshProposal(id);
    // With the line endings of the file, and with what the user changed.
    expect((await proposal())!.files).toEqual([{ path: 'tests/outro.test.js', original: 'do usuário\r\n', content: 'ajustado\r\nfim', problem: null }]);
    service.writeProposal(id, ['tests/outro.test.js']);
    expect(await proposal()).toBeNull();
  });
});

describe('o histórico', () => {
  it('não reaproveita códigos e conta o que cada arquivo tem', async () => {
    const { service, store } = setup();
    const cwd = folderWith(PROJECT);
    const reference = { file: 'src/soma.js', line: 1, quote: '' };
    const first = service.createSuite(cwd, 'Um', { kind: 'files', files: ['src/soma.js'] });
    const [a, b] = store.addScenarios(first, [scenarioWith({ references: [reference, reference] }), scenarioWith()], 'ai');
    store.deleteScenario(b!);
    const second = service.createSuite(process.platform === 'win32' ? cwd.toUpperCase() : `${cwd}/`, 'Dois', { kind: 'files', files: ['src/soma.js'] });
    const [c, d] = store.addScenarios(second, [scenarioWith({ references: [reference] }), scenarioWith({ references: [reference] })], 'ai');
    expect(store.scenarios(second).map(({ number }) => number)).toEqual([3, 4]);
    store.review([d!], 'rejected');
    store.setResults(cwd, new Map([[1, { outcome: 'passed', message: '' }], [3, { outcome: 'failed', message: 'x' }]]), 5);
    expect(store.coverage(cwd)).toEqual([{ file: 'src/soma.js', scenarios: 2, automated: 0, passed: 1, failed: 1 }]);
    expect(store.suitesOf(cwd).map(({ title }) => title)).toEqual(['Dois', 'Um']);
    store.moveScenario(d!, -1);
    expect(store.scenarios(second).map(({ id }) => id)).toEqual([d, c]);
    store.moveScenario(d!, 99);
    expect(store.scenarios(second).map(({ id }) => id)).toEqual([c, d]);
    await service.deleteSuite(second);
    expect(store.suitesOf(cwd)).toHaveLength(1);
    expect(() => store.suiteOf(c!)).toThrow('não existe mais');
    expect(store.suiteOf(a!).title).toBe('Um');
  });

  it('um arquivo de teste dividido por dois conjuntos conta certo nos dois', () => {
    const { service, store } = setup();
    const cwd = folderWith(PROJECT);
    const [one, two] = ['Um', 'Dois'].map((title) => service.createSuite(cwd, title, { kind: 'files', files: ['src/soma.js'] }));
    store.addScenarios(one!, [scenarioWith()], 'user');
    store.addScenarios(two!, [scenarioWith()], 'user');
    store.addTests(one!, 'tests/a.test.js', [1]);
    store.addTests(two!, 'tests/a.test.js', [1, 2]);
    expect([one!, two!].map((id) => store.scenarios(id)[0]!.tests)).toEqual([['tests/a.test.js'], ['tests/a.test.js']]);
    // Written again without the first one.
    store.addTests(two!, 'tests/a.test.js', [2]);
    expect([one!, two!].map((id) => store.scenarios(id)[0]!.tests)).toEqual([[], ['tests/a.test.js']]);
  });

  it('continua lá depois de fechar', () => {
    const file = join(folderWith(), 'dados.db');
    const before = new Store(file);
    before.touchProject('C:\\Loja');
    before.setCommand(process.platform === 'win32' ? 'c:\\loja' : 'C:\\Loja', 'npm test');
    before.addScenarios(before.createSuite('C:\\Loja', 'Um', { kind: 'description', text: 'x', source: null }), [scenarioWith()], 'user');
    before.close();
    const after = new Store(file);
    stores.push(after);
    expect(after.commandOf('C:\\Loja\\')).toBe('npm test');
    expect(after.scenarios(1)).toMatchObject([{ title: 'Soma dois números', number: 1 }]);
  });
});
