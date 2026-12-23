// Checks what the environment screen says for each state a CLI can be in, using fake CLIs.
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { fakeProfile, statusCli } from '../../../testing/fake-clis.mjs';
import { launchApp, shots } from '../../../testing/launch.mjs';

const claude = (loggedIn) =>
  statusCli({ version: '2.1.317 (Claude Code)', stdout: JSON.stringify({ loggedIn, authMethod: 'claude.ai' }), code: loggedIn ? 0 : 1 });

const scenarios = {
  prontos: {
    clis: { claude: claude(true), codex: statusCli({ version: 'codex-cli 0.166.0', stderr: 'Logged in using ChatGPT\n' }) },
    expected: { claude: 'Pronto', codex: 'Pronto' },
  },
  pendentes: { clis: { claude: claude(false) }, expected: { claude: 'Sem login', codex: 'Não instalado' } },
  quebrado: {
    clis: { claude: claude(true), codex: statusCli({ version: 'codex-cli 0.166.0', stderr: 'panic\n', code: 2 }) },
    expected: { claude: 'Pronto', codex: 'Falha na verificação' },
  },
};

async function run([name, { clis, expected }]) {
  const { page, errors, close } = await launchApp('ia-desktop', fakeProfile(clis));
  try {
    await page.getByRole('button', { name: /^Ambiente/ }).click();
    await page.getByRole('button', { name: 'Verificar de novo' }).and(page.locator(':enabled')).waitFor({ timeout: 60_000 });
    for (const [id, label] of Object.entries(expected)) {
      assert.equal((await page.getByTestId(`provider-${id}`).locator('.state').innerText()).trim(), label, `${name}: ${id}`);
    }
    assert.ok(await page.evaluate(() => typeof window.require === 'undefined' && typeof window.process === 'undefined'));
    assert.deepEqual(errors, []);
    await page.screenshot({ path: join(shots, `environment-${name}.png`) });
    console.log(`ok ${name}`);
  } finally {
    await close();
  }
}

const results = await Promise.allSettled(Object.entries(scenarios).map(run));
const failures = results.filter((result) => result.status === 'rejected');
for (const { reason } of failures) console.error(reason);
process.exitCode = failures.length ? 1 : 0;
