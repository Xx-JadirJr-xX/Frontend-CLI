import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { CodexProvider } from '@platform/main/providers/codex';
import { Service } from '@tool/main/service';
import { Store } from '@tool/main/store';
import { folderWith } from '../helpers';

// This test may itself run inside a Claude Code session.
for (const key of Object.keys(process.env)) if (/^(CLAUDE|ANTHROPIC_BASE_URL|CODEX_COMPANION)/.test(key)) delete process.env[key];

/** The cheapest one. */
const ai = { provider: 'codex' as const, model: 'gpt-6-luna', effort: 'low' };

it('o Codex real vai do arquivo ao teste que passa', async () => {
  const cwd = folderWith({
    'package.json': JSON.stringify({ type: 'module', scripts: { test: 'node --test' } }),
    'src/frete.js': `/** Frete em reais. Grátis a partir de 100 reais em compras. */
export function calcularFrete(compras, estado) {
  if (typeof compras !== 'number' || compras < 0) throw new TypeError('Valor de compras inválido');
  if (compras >= 100) return 0;
  return estado === 'SP' ? 10 : 25;
}
`,
    'tests/outro.test.js': "import assert from 'node:assert/strict';\nimport { test } from 'node:test';\n\ntest('soma', () => assert.equal(1 + 1, 2));\n",
  });
  execFileSync('git', ['init', '-q'], { cwd });
  const codex = new CodexProvider('0.0.0', () => {});
  const store = new Store(join(folderWith(), 'dados.db'));
  const service = new Service({ store, providers: { codex, claude: codex }, broadcast: () => {} });
  const settle = async () => {
    while (service.jobs.state().jobs.length) await new Promise((done) => setTimeout(done, 200));
    return service.jobs.state().reports[0]?.report ?? null;
  };
  try {
    const id = service.createSuite(cwd, 'Frete', { kind: 'files', files: ['src/frete.js'] });
    let since = Date.now();
    service.generate(id, ai, { kinds: [], amount: 4, request: '' });
    const generated = await settle();
    const { scenarios } = await service.suite(id);
    console.log(`${Date.now() - since} ms`, generated, JSON.stringify(scenarios.map(({ title, kind, expected, references }) => ({ title, kind, expected, references })), null, 1));
    expect(generated?.tone).toBe('info');
    expect(scenarios.length).toBeGreaterThan(0);
    expect(scenarios.flatMap(({ references }) => references).some(({ state }) => state === 'found')).toBe(true);

    since = Date.now();
    service.automate(id, ai, scenarios.map((scenario) => scenario.id), '');
    const automated = await settle();
    const { proposal } = await service.suite(id);
    console.log(`${Date.now() - since} ms`, automated, proposal?.files.map(({ path, problem, content }) => `${path} ${problem}\n${content}`).join('\n'), proposal?.notes);
    service.writeProposal(id, proposal!.files.filter(({ problem }) => !problem).map(({ path }) => path));
    const { command, folder } = service.prepareRun(id, (await service.project(cwd)).framework!.command, true);
    service.run(id, command, folder);
    console.log(await settle());
    const after = await service.suite(id);
    console.log(after.scenarios.map(({ number, result }) => `CT-${number} ${result?.outcome}`).join(', '));
    expect(after.scenarios.some(({ result }) => result?.outcome === 'passed')).toBe(true);
  } finally {
    await service.jobs.stopAll();
    codex.dispose();
    store.close();
  }
});
