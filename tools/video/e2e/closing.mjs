// Leaving in the middle of the work: it asks first, and leaves no FFmpeg running and no half-made file.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { basename, join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { promisify } from 'node:util';
import { fakeProfile } from '../../../testing/fake-clis.mjs';
import { launchApp } from '../../../testing/launch.mjs';
import { choose, sample, workFolder } from './support/samples.mjs';

const folder = workFolder();
const long = sample(join(folder, 'longo.mp4'), { seconds: 60, size: '1280x720' });
const profile = fakeProfile({});

/** Only the ones of this test: other programs of the computer use FFmpeg too. */
const running = async () => {
  const script = `@(Get-CimInstance Win32_Process -Filter "Name='ffmpeg.exe'" | Where-Object { $_.CommandLine -like '*${basename(folder)}*' }).Count`;
  return Number((await promisify(execFile)('powershell', ['-NoProfile', '-Command', script])).stdout.trim());
};
const until = async (what, check) => {
  for (const limit = Date.now() + 20_000; !(await check()); await sleep(100)) if (Date.now() > limit) throw new Error(`Esperando: ${what}`);
};
const partials = () => readdirSync(folder).filter((name) => name.includes('.parcial-'));

async function start() {
  const launched = await launchApp('video', profile);
  const { app, page } = launched;
  page.setDefaultTimeout(30_000);
  await choose(app, long);
  await page.getByRole('radio', { name: /Do meu jeito/ }).check();
  await page.getByRole('group', { name: 'Ajustes' }).getByLabel('Formato').selectOption('webm');
  await page.getByRole('button', { name: 'Escolher vídeos' }).click();
  await page.locator('[data-convert]:enabled').click();
  await page.locator('.job').getByText(/%/).waitFor();
  assert.equal(await running(), 1);
  assert.equal(partials().length, 1);
  return launched;
}
/** Closes the window the way the user does, with an answer ready for the question. */
const leave = (app, answer) =>
  app.evaluate(({ BrowserWindow, dialog }, response) => {
    globalThis.asked = 0;
    dialog.showMessageBoxSync = () => ((globalThis.asked += 1), response);
    setTimeout(() => BrowserWindow.getAllWindows()[0].close(), 50);
  }, answer);

{
  const { app, page, close } = await start();
  try {
    await leave(app, 1);
    await sleep(500);
    assert.equal(await app.evaluate(() => globalThis.asked), 1);
    await page.locator('.job').getByText(/%/).waitFor();
    assert.equal(await running(), 1);
    console.log('ok pergunta antes de sair, e continua se o usuário desistir');
    // Paused is the harder case: the process has to end without going on.
    await page.getByRole('button', { name: 'Pausar', exact: true }).click();
    await leave(app, 0);
    await until('o FFmpeg encerrar', async () => (await running()) === 0);
    await until('a pasta parcial sumir', () => partials().length === 0);
    assert.deepEqual(readdirSync(folder), ['longo.mp4']);
    console.log('ok sai sem deixar processos nem arquivos');
  } finally {
    await close();
  }
}
// Windows ends the FFmpeg together with the tool, even one that is stopped.
for (const paused of [false, true]) {
  const { app, page, close } = await start();
  try {
    if (paused) {
      await page.getByRole('button', { name: 'Pausar', exact: true }).click();
      await page.locator('.job').getByText(/^Pausado em/).waitFor();
    }
    process.kill(await app.evaluate(() => process.pid));
    await until('o FFmpeg encerrar com a queda', async () => (await running()) === 0);
    assert.equal(partials().length, 1);
  } finally {
    await close();
  }
  const again = await launchApp('video', profile);
  try {
    await until('a limpeza', () => partials().length === 0);
    assert.deepEqual(readdirSync(folder), ['longo.mp4']);
    console.log(`${paused ? 'ok pausado: ' : 'ok '}uma queda leva o FFmpeg junto, e a próxima abertura limpa o que ficou`);
  } finally {
    await again.close();
  }
}
