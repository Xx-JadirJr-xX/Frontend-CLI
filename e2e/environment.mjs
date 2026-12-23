import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { launchApp, shots } from './launch.mjs';

const { app, page, errors } = await launchApp({ userData: mkdtempSync(join(tmpdir(), 'dueto-e2e-')) });
try {
  await page.getByRole('button', { name: 'Verificar de novo' }).and(page.locator(':enabled')).waitFor({ timeout: 40_000 });
  for (const id of ['claude', 'codex']) {
    console.log(`[${id}]`, (await page.getByTestId(`provider-${id}`).innerText()).replace(/\n+/g, ' | '));
  }
  for (const colorScheme of ['light', 'dark']) {
    await page.emulateMedia({ colorScheme });
    await page.screenshot({ path: join(shots, `environment-${colorScheme}.png`) });
  }
  const isolated = await page.evaluate(() => typeof window.require === 'undefined' && typeof window.process === 'undefined');
  if (!isolated) throw new Error('A interface tem acesso ao Node.');
  if (errors.length) throw new Error(`Erros no console: ${errors.join('; ')}`);
  console.log('ok');
} finally {
  await app.close();
}
