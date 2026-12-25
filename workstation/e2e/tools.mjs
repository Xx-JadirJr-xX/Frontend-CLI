// The workstation: shows every tool, opens one in a process of its own and follows what goes on in it.
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fakeProfile } from '../../testing/fake-clis.mjs';
import { launchApp, shots } from '../../testing/launch.mjs';

/** A tool that opens a window, says that it is running and leaves when a file shows up. */
const main = `
  const { app, BrowserWindow } = require('electron');
  const { existsSync, mkdirSync, rmSync, writeFileSync } = require('node:fs');
  const root = app.commandLine.getSwitchValue('workstation-root');
  // As every tool does. The usual place does not exist in the profile of a test.
  app.setPath('userData', root + '/data/ai-compare');
  const mine = root + '/running/ai-compare.json';
  app.whenReady().then(() => {
    new BrowserWindow({ width: 300, height: 200, title: 'Prova' });
    mkdirSync(root + '/running', { recursive: true });
    writeFileSync(mine, JSON.stringify({ pid: process.pid, activity: { text: 'comparando', tone: 'info' } }));
    setInterval(() => existsSync(root + '/feche') && (rmSync(mine), app.exit()), 200);
  });`;

const profile = fakeProfile({ codex: readFileSync(new URL('../../testing/fake-codex.cjs', import.meta.url), 'utf8') });
const tools = join(profile.root, 'prova');
mkdirSync(join(tools, 'ai-compare', 'out', 'main'), { recursive: true });
writeFileSync(join(tools, 'ai-compare', 'out', 'main', 'index.js'), main);

const { page, errors, close } = await launchApp('workstation', profile, [`--tools=${tools}`]);
const cards = page.locator('.catalog li');
const row = cards.filter({ hasText: 'AI Compare' });
try {
  page.setDefaultTimeout(30_000);
  await page.getByRole('heading', { name: 'Ferramentas', level: 1 }).waitFor();
  assert.equal(await cards.count(), 7);
  assert.equal(await page.getByRole('button', { name: /^Abrir / }).count(), 7);
  assert.equal(await page.getByRole('button', { name: /baixar|instalar|atualiza/i }).count(), 0);
  const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  await page.getByText(`Versão ${version}`, { exact: true }).waitFor();
  await page.screenshot({ path: join(shots, 'home.png') });
  console.log('ok mostra as sete, prontas para abrir');

  await page.getByRole('button', { name: 'Abrir AI Compare' }).click();
  await row.getByText('comparando').waitFor();
  await row.getByText('Mostrar').waitFor();
  writeFileSync(join(profile.root, 'feche'), '');
  await row.getByText('comparando').waitFor({ state: 'detached' });
  rmSync(join(profile.root, 'feche'));
  await row.getByText('Abrir', { exact: true }).waitFor();
  console.log('ok abre em um processo próprio e acompanha');

  // One that is not where it should be, as when an antivirus takes it away.
  await page.getByRole('button', { name: 'Abrir Imagem' }).click();
  await page.getByText('Esta ferramenta ainda não foi compilada').waitFor();
  await page.getByRole('button', { name: 'Fechar aviso' }).click();
  await page.getByRole('button', { name: 'Abrir Imagem' }).and(page.locator(':enabled')).waitFor();
  console.log('ok diz quando falta uma');

  await page.getByRole('navigation').getByRole('button', { name: 'Configurações' }).click();
  await page.getByLabel('Tema', { exact: true }).selectOption('dark');
  assert.equal(await page.getByText('Atalho para abrir o app').count(), 0);
  await page.getByRole('navigation').getByRole('button', { name: /Ambiente/ }).click();
  await page.getByRole('heading', { name: 'Ambiente' }).waitFor();
  assert.equal(JSON.parse(readFileSync(join(profile.root, 'settings.json'), 'utf8')).theme, 'dark');
  // Only a packaged program cleans up what older versions downloaded.
  assert.ok(existsSync(tools));
  console.log('ok configurações e ambiente');
  assert.deepEqual(errors, []);
} catch (error) {
  await page.screenshot({ path: join(shots, 'tools-failure.png') });
  throw error;
} finally {
  await close();
}
