// The converter, from choosing the files to finding them ready.
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fakeProfile } from '../../../testing/fake-clis.mjs';
import { launchApp, shots } from '../../../testing/launch.mjs';
import { choose, probe, sample, workFolder } from './support/samples.mjs';

const folder = workFolder();
const beach = sample(join(folder, 'praia do Zé.mov'));
const party = sample(join(folder, '-festa & "bolo".mp4'.replaceAll('"', "'")), { size: '360x640' });
const text = join(folder, 'notas.mp4');
writeFileSync(text, 'não é um vídeo');
const before = readFileSync(beach);

const { app, page, errors, close } = await launchApp('video', fakeProfile({}));
page.setDefaultTimeout(30_000);
const rows = page.getByRole('list', { name: 'Para converter' }).getByRole('listitem');
const jobs = page.locator('.job');
const convert = page.locator('[data-convert]');
try {
  await page.getByRole('heading', { name: 'Converter' }).waitFor();
  assert.ok(await convert.isDisabled());
  await page.screenshot({ path: join(shots, 'video-vazio.png') });
  await choose(app, beach, party, text);
  await page.getByRole('button', { name: 'Escolher vídeos' }).click();
  await page.getByRole('alert').getByText('notas.mp4').waitFor();
  assert.equal(await rows.count(), 2);
  await page.getByText('360 × 640').waitFor();
  await page.getByRole('button', { name: 'Fechar aviso' }).click();
  console.log('ok aceita vídeos e explica o que não é um');

  await page.getByRole('radio', { name: /Do meu jeito/ }).check();
  await page.getByLabel('Resolução').selectOption('360');
  await page.getByLabel('Quadros por segundo').selectOption('15');
  await page.screenshot({ path: join(shots, 'video-conversor.png') });
  await convert.click();
  await jobs.getByText(/^Pronto: praia do Zé - convertido\.mp4/).waitFor();
  await jobs.getByText(/^Pronto: -festa/).waitFor();
  assert.deepEqual(probe(join(folder, 'praia do Zé - convertido.mp4')), { duration: 2, codec: 'h264', width: 640, height: 360, sound: 'aac' });
  assert.ok(readFileSync(beach).equals(before));
  assert.equal(await rows.count(), 0);
  await page.screenshot({ path: join(shots, 'video-prontos.png') });
  console.log('ok converte dois, com nomes difíceis, e não toca nas originais');

  // Asked for in every way the page has, only what was chosen comes.
  for (const address of ['midia://arquivo/C:/Windows/Web/Screen/img100.jpg', 'midia://arquivo/..%2F..%2Fimg100.jpg', 'file:///C:/Windows/Web/Screen/img100.jpg']) {
    assert.equal(await page.evaluate((src) => new Promise((done) => Object.assign(new Image(), { onload: () => done('veio'), onerror: () => done('recusado'), src })), address), 'recusado');
  }
  errors.length = 0;
  assert.equal(await page.evaluate(() => window.app.convert(['C:\\Windows'], {}).then(() => 'foi', () => 'recusado')), 'recusado');
  console.log('ok a página não alcança outros arquivos');

  const other = join(folder, 'saída');
  mkdirSync(other);
  await choose(app, other);
  await page.getByRole('button', { name: 'Trocar pasta' }).click();
  await page.getByText('Salvar em saída').waitFor();
  const long = sample(join(folder, 'longo.mp4'), { seconds: 40, size: '1280x720' });
  await choose(app, long);
  await page.getByRole('button', { name: 'Escolher vídeos' }).click();
  await page.getByRole('group', { name: 'Ajustes' }).getByLabel('Formato').selectOption('webm');
  await page.getByLabel('Resolução').selectOption('');
  await page.getByLabel('Quadros por segundo').selectOption('');
  await convert.click();
  const job = jobs.filter({ hasText: 'longo.mp4' });
  await job.getByText(/%, falta/).waitFor();
  await page.getByRole('button', { name: 'Pausar', exact: true }).click();
  await job.getByText(/^Pausado em/).waitFor();
  await page.waitForTimeout(500);
  const held = await job.locator('progress').getAttribute('value');
  await page.waitForTimeout(1000);
  assert.equal(await job.locator('progress').getAttribute('value'), held);
  assert.equal(readdirSync(other).filter((name) => name.includes('.parcial-')).length, 1);
  await page.getByRole('button', { name: 'Continuar' }).click();
  await page.waitForFunction((value) => Number(document.querySelector('.job progress')?.getAttribute('value')) > Number(value), held);
  await page.getByRole('button', { name: 'Cancelar longo.mp4' }).click();
  await job.getByText('Cancelado').waitFor();
  assert.deepEqual(readdirSync(other), []);
  assert.ok(!existsSync(join(folder, 'longo - convertido.webm')));
  console.log('ok pausa, continua e cancela, sem deixar arquivos');

  await page.getByRole('button', { name: 'Limpar os terminados' }).click();
  await page.getByText('Fila').waitFor({ state: 'hidden' });
  assert.deepEqual(errors, []);
} catch (error) {
  await page.screenshot({ path: join(shots, 'video-falha-conversor.png') }).catch(() => {});
  throw error;
} finally {
  await close();
}
