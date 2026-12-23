// The app outside its window: the shortcut that works in any program and the icon next to the clock.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fakeProfile } from '../../../testing/fake-clis.mjs';
import { launchApp, shots } from '../../../testing/launch.mjs';

const { root, env } = fakeProfile({});
const { app, page, errors, close } = await launchApp('ia-desktop', { root, env });
const visible = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isVisible());
const saved = () => JSON.parse(readFileSync(join(root, 'settings.json'), 'utf8'));
try {
  page.setDefaultTimeout(40_000);
  await page.getByRole('button', { name: 'Configurações' }).click();
  await page.getByRole('button', { name: /^Atalho para abrir o app/ }).click();
  // An unlikely combination, so the computer this runs on does not notice.
  const registered = () => app.evaluate(({ globalShortcut }) => globalShortcut.isRegistered('Control+Alt+Shift+F11'));
  await page.keyboard.press('Control+Alt+Shift+F11');
  await page.getByText('Ctrl+Alt+Shift+F11').waitFor();
  assert.equal(await registered(), true);
  assert.equal(saved().globalShortcut, 'Control+Alt+Shift+F11');
  await page.getByText('Continuar na bandeja ao fechar').scrollIntoViewIfNeeded();
  await page.screenshot({ path: join(shots, 'background.png') });
  // A combination of the app itself can be recorded without running it.
  await page.getByRole('button', { name: /^Atalho para abrir o app/ }).click();
  await page.keyboard.press('Control+b');
  await page.getByText('Ctrl+B', { exact: true }).waitFor();
  assert.equal(await page.locator('.sidebar').isVisible(), true);
  assert.equal(await registered(), false);
  await page.getByRole('button', { name: 'Desativar' }).click();
  await page.getByText('Definir atalho').waitFor();
  assert.equal(saved().globalShortcut, null);
  console.log('ok atalho global');

  await page.getByLabel('Continuar na bandeja ao fechar').check();
  await page.waitForTimeout(300);
  assert.equal(saved().keepInTray, true);
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close());
  assert.equal(await visible(), false);
  // Opening the app again brings back the one that is running.
  await app.evaluate(({ app }) => app.emit('second-instance'));
  assert.equal(await visible(), true);
  assert.deepEqual(errors, []);

  // What the app does ends with `quit`. Playwright's debugger can keep Electron itself around for longer.
  const marker = join(root, 'saiu');
  await app.evaluate(({ app }, path) => void app.on('quit', () => process.getBuiltinModule('node:fs').writeFileSync(path, '')), marker);
  const asked = Date.now();
  const gone = app.waitForEvent('close', { timeout: 10_000 }).then(() => true, () => false);
  await app.evaluate(({ app }) => void setTimeout(() => app.quit(), 0));
  while (!existsSync(marker) && Date.now() - asked < 20_000) await sleep(50);
  assert.ok(existsSync(marker), 'Sair encerra o app mesmo com a bandeja');
  console.log(`ok bandeja (saiu em ${((Date.now() - asked) / 1000).toFixed(1)} s)`);
  if (!(await gone)) console.log('   (o Electron ficou preso ao depurador do teste)');
} finally {
  await close();
}
