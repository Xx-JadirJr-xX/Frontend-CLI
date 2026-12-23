// The real package, installed by the workstation and opened by it. Needs `npm run pack -- image`.
import assert from 'node:assert/strict';
import { createReadStream, existsSync, mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fakeProfile } from '../../../testing/fake-clis.mjs';
import { launchApp, root } from '../../../testing/launch.mjs';
import { answerDialogs, sampleFolder } from './support/samples.mjs';

const release = join(root, 'release', 'tools');
const description = readdirSync(release).filter((file) => /^image-.*\.json$/.test(file)).sort().at(-1);
const item = JSON.parse(readFileSync(join(release, description), 'utf8'));
const server = createServer((request, response) => {
  if (request.url === '/catalog.json') response.end(JSON.stringify({ v: 1, packages: [{ ...item, url: `http://127.0.0.1:${server.address().port}/pacote.zip` }] }));
  else createReadStream(join(release, description.replace(/json$/, 'zip'))).pipe(response);
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const options = { executablePath: process.env.WORKSTATION_EXE };
const catalog = `--catalog=http://127.0.0.1:${server.address().port}/catalog.json`;
const profile = fakeProfile({});

const hub = await launchApp('workstation', profile, [catalog], options);
try {
  hub.page.setDefaultTimeout(15_000);
  await hub.page.getByRole('button', { name: 'Baixar Imagem' }).click();
  await hub.page.getByRole('button', { name: 'Abrir Imagem' }).waitFor();
  console.log(`ok instala a Imagem ${item.version} (${(item.size / 1_000_000).toFixed(1)} MB)`);
} finally {
  server.close();
  await hub.close();
}

const installed = join(profile.root, 'tools', 'image', item.version);
for (const file of ['licenses/AVISOS.txt', 'licenses/LGPL-3.0.txt', 'node_modules/sharp/LICENSE']) assert.ok(existsSync(join(installed, file)), file);

const { folder } = await sampleFolder(mkdtempSync(join(tmpdir(), 'imagem-')));
const { app, page, errors, close } = await launchApp('workstation', profile, [catalog, '--tool=image'], options);
try {
  page.setDefaultTimeout(15_000);
  assert.equal(await page.title(), 'Imagem');
  await page.getByRole('heading', { name: 'Converter imagens' }).waitFor();
  await answerDialogs(app, { open: [folder] });
  await page.getByRole('button', { name: 'Adicionar pasta' }).click();
  await page.getByRole('radio', { name: 'AVIF' }).check({ force: true });
  await page.getByRole('radio', { name: 'Junto de cada original' }).check();
  await page.getByRole('button', { name: 'Converter 6 imagens' }).click();
  await page.getByText('4 imagens convertidas').waitFor();
  assert.ok(existsSync(join(folder, 'a-foto.avif')));
  // The engine that did it came in the package, and is not the one of this repository.
  await page.getByRole('button', { name: 'Ações de e-tela.png' }).click();
  await page.getByRole('menuitem', { name: 'Editar' }).click();
  await page.locator('canvas[data-testid=result][data-state=full]').waitFor();
  assert.deepEqual(errors, []);
  console.log('ok o pacote abre, converte e edita');
} finally {
  await close();
}
