// The real package, installed as the workstation does it. Needs `npm run build -- workstation` and `npm run pack -- video`.
import assert from 'node:assert/strict';
import { createReadStream, existsSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { fakeProfile } from '../../../testing/fake-clis.mjs';
import { launchApp, root } from '../../../testing/launch.mjs';
import { choose, probe, sample, workFolder } from './support/samples.mjs';

const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const isWindows = process.platform === 'win32';
const file = join(root, 'release', 'tools', `video-${version}${isWindows ? '' : '-linux'}`);
const item = JSON.parse(readFileSync(`${file}.json`, 'utf8'));
const server = createServer((request, response) => {
  if (request.url === '/catalog.json') response.end(JSON.stringify({ v: 1, packages: [{ ...item, url: `http://127.0.0.1:${server.address().port}/pacote.zip` }] }));
  else createReadStream(`${file}.zip`).pipe(response);
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
/** A packaged workstation, in place of the one that was built. */
const options = { executablePath: process.env.WORKSTATION_EXE };
const catalog = `--catalog=http://127.0.0.1:${server.address().port}/catalog.json`;
const profile = fakeProfile({});

const hub = await launchApp('workstation', profile, [catalog], options);
try {
  hub.page.setDefaultTimeout(60_000);
  await hub.page.getByRole('button', { name: 'Baixar Vídeo' }).click();
  await hub.page.getByRole('button', { name: 'Abrir Vídeo' }).waitFor();
  const installed = join(profile.root, 'tools', 'video', version);
  // On Linux FFmpeg is the one of the system.
  if (isWindows) for (const name of ['ffmpeg/LICENSE.txt', 'ffmpeg/README.txt', 'ffmpeg/LEIA-ME.txt', 'licencas/koffi.txt']) assert.ok(existsSync(join(installed, name)), name);
  console.log(`ok instala com as licenças (${Math.round(item.size / 1_000_000)} MB)`);
} finally {
  server.close();
  await hub.close();
}

const folder = workFolder();
const { app, page, errors, close } = await launchApp('workstation', profile, [catalog, '--tool=video'], options);
try {
  page.setDefaultTimeout(60_000);
  assert.equal(await page.title(), 'Vídeo');
  await choose(app, sample(join(folder, 'teste.mov'), { seconds: 20, size: '1280x720' }));
  await page.getByRole('button', { name: 'Escolher vídeos' }).click();
  await page.locator('[data-convert]:enabled').click();
  // The pause needs a native library, which has to have come along.
  await page.locator('.job').getByText(/%/).waitFor();
  await page.getByRole('button', { name: 'Pausar', exact: true }).click();
  await page.waitForTimeout(500);
  const held = await page.locator('.job progress').getAttribute('value');
  await page.waitForTimeout(1500);
  assert.equal(await page.locator('.job progress').getAttribute('value'), held);
  await page.getByRole('button', { name: 'Continuar' }).click();
  await page.getByText(/^Pronto: teste - convertido\.mp4/).waitFor();
  assert.equal(probe(join(folder, 'teste - convertido.mp4')).duration, 20);
  assert.deepEqual(errors, []);
  console.log('ok converte e pausa com o que veio no pacote');
} finally {
  await close();
}
