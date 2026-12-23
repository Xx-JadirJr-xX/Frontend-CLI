// The workstation: finds, downloads, opens, updates and removes a tool, served by this same computer.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import yazl from 'yazl';
import { fakeProfile } from '../../testing/fake-clis.mjs';
import { launchApp, shots } from '../../testing/launch.mjs';

const RUNTIME = Number(/RUNTIME = (\d+)/.exec(readFileSync(new URL('../../platform/shared/package.ts', import.meta.url), 'utf8'))[1]);

/** A tool that opens a window, says that it is running and leaves when a file shows up. */
const main = (version) => `
  const { app, BrowserWindow } = require('electron');
  const { existsSync, mkdirSync, rmSync, writeFileSync } = require('node:fs');
  const root = app.commandLine.getSwitchValue('workstation-root');
  const mine = root + '/running/ai-compare.json';
  app.whenReady().then(() => {
    new BrowserWindow({ width: 300, height: 200, title: 'Prova' });
    mkdirSync(root + '/running', { recursive: true });
    writeFileSync(mine, JSON.stringify({ pid: process.pid, activity: { text: 'comparando na ${version}', tone: 'info' } }));
    writeFileSync(root + '/data-dir.txt', app.getPath('userData'));
    setInterval(() => existsSync(root + '/feche') && (rmSync(mine), app.exit()), 200);
  });`;

async function pack(version, id = 'ai-compare') {
  const zip = new yazl.ZipFile();
  zip.addBuffer(Buffer.from(JSON.stringify({ id, name: 'AI Compare', version, runtime: RUNTIME })), 'manifest.json');
  zip.addBuffer(Buffer.from(main(version)), 'main/index.js');
  zip.addBuffer(Buffer.alloc(3_000_000, version), 'peso.bin', { compress: false });
  zip.end();
  const parts = [];
  for await (const part of zip.outputStream) parts.push(part);
  return Buffer.concat(parts);
}

const files = { '1.0.0': await pack('1.0.0'), '1.1.0': await pack('1.1.0') };
let packages = [];
let slow = true;
const server = createServer(async (request, response) => {
  if (request.url === '/catalog.json') return response.end(JSON.stringify({ v: 1, packages }));
  const file = files[request.url.slice(1)];
  if (!file) return response.writeHead(404).end();
  for (let at = 0; at < file.length && !response.destroyed; at += 300_000) {
    response.write(file.subarray(at, at + 300_000));
    if (slow) await sleep(250);
  }
  response.end();
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const address = `http://127.0.0.1:${server.address().port}`;
const offer = (version, changes = {}) => ({ id: 'ai-compare', name: 'AI Compare', version, runtime: RUNTIME, url: `${address}/${version}`, size: files[version].length, sha256: createHash('sha256').update(files[version]).digest('hex'), ...changes });

const profile = fakeProfile({ codex: readFileSync(new URL('../../testing/fake-codex.cjs', import.meta.url), 'utf8') });
const { page, errors, close } = await launchApp('workstation', profile, [`--catalog=${address}/catalog.json`]);
const row = page.locator('.catalog li', { hasText: 'AI Compare' });
const folder = (version) => join(profile.root, 'tools', 'ai-compare', version);
const refresh = () => page.getByRole('button', { name: 'Procurar atualizações' }).click();
try {
  page.setDefaultTimeout(30_000);
  await page.getByRole('heading', { name: 'Ferramentas', level: 1 }).waitFor();
  // Nothing published: everything is still being made.
  assert.equal(await page.getByRole('region', { name: 'Em desenvolvimento' }).getByRole('listitem').count(), 7);

  // One for another workstation is not offered.
  packages = [offer('1.1.0', { runtime: RUNTIME + 1 }), offer('1.0.0', { sha256: '0'.repeat(64) })];
  await refresh();
  slow = false;
  await page.getByRole('button', { name: 'Baixar AI Compare' }).click();
  await page.getByText('O download não chegou inteiro').waitFor();
  assert.ok(!existsSync(folder('1.0.0')));
  await page.getByRole('button', { name: 'Fechar aviso' }).click();
  console.log('ok recusa um arquivo alterado');

  packages = [offer('1.0.0')];
  await refresh();
  slow = true;
  await page.getByRole('button', { name: 'Baixar AI Compare' }).click();
  await page.getByRole('progressbar', { name: 'Baixando AI Compare' }).waitFor();
  await page.screenshot({ path: join(shots, 'downloading.png') });
  await page.getByRole('button', { name: 'Cancelar o download de AI Compare' }).click();
  await page.getByRole('button', { name: 'Baixar AI Compare' }).click();
  await page.getByRole('button', { name: 'Abrir AI Compare' }).waitFor();
  assert.ok(existsSync(join(folder('1.0.0'), 'peso.bin')));
  await page.screenshot({ path: join(shots, 'home.png') });
  console.log('ok baixa, cancela e instala');

  await page.getByRole('button', { name: 'Abrir AI Compare' }).click();
  await row.getByText('comparando na 1.0.0').waitFor();
  assert.equal(readFileSync(join(profile.root, 'data-dir.txt'), 'utf8'), join(profile.root, 'data', 'ai-compare'));
  assert.equal(await row.getByRole('button', { name: 'Desinstalar AI Compare' }).count(), 0);
  console.log('ok abre em um processo próprio');

  slow = false;
  packages = [offer('1.0.0'), offer('1.1.0')];
  await refresh();
  await page.getByRole('button', { name: 'Atualizar AI Compare para 1.1.0' }).click();
  await row.getByText('1.1.0', { exact: true }).waitFor();
  writeFileSync(join(profile.root, 'feche'), '');
  await row.getByText('comparando').waitFor({ state: 'detached' });
  rmSync(join(profile.root, 'feche'));
  await page.getByRole('button', { name: 'Abrir AI Compare' }).click();
  await row.getByText('comparando na 1.1.0').waitFor();
  writeFileSync(join(profile.root, 'feche'), '');
  await row.getByText('comparando').waitFor({ state: 'detached' });
  console.log('ok atualiza com a ferramenta aberta');

  server.close();
  server.closeAllConnections();
  await refresh();
  await page.getByText('Não foi possível consultar as ferramentas').waitFor();
  await page.getByRole('button', { name: 'Desinstalar AI Compare' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Desinstalar' }).click();
  // Still offered, from the last time the catalogue was read.
  await page.getByRole('button', { name: 'Baixar AI Compare' }).waitFor();
  assert.ok(!existsSync(folder('1.1.0')));
  assert.ok(existsSync(join(profile.root, 'data', 'ai-compare')));
  console.log('ok desinstala e guarda os dados');

  await page.getByRole('navigation').getByRole('button', { name: 'Configurações' }).click();
  await page.getByLabel('Tema', { exact: true }).selectOption('dark');
  assert.equal(await page.getByText('Atalho para abrir o app').count(), 0);
  await page.getByRole('navigation').getByRole('button', { name: /Ambiente/ }).click();
  await page.getByRole('heading', { name: 'Ambiente' }).waitFor();
  assert.equal(JSON.parse(readFileSync(join(profile.root, 'settings.json'), 'utf8')).theme, 'dark');
  console.log('ok configurações e ambiente');
  // The browser itself complains about the download that failed on purpose.
  assert.deepEqual(errors, []);
} catch (error) {
  await page.screenshot({ path: join(shots, 'tools-failure.png') });
  throw error;
} finally {
  server.close();
  await close();
}
