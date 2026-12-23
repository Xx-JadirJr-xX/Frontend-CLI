// The editor: a project from two videos, everything that can be done to it, and the finished video.
import assert from 'node:assert/strict';
import { mkdirSync, readdirSync, readFileSync, renameSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fakeProfile } from '../../../testing/fake-clis.mjs';
import { launchApp, shots } from '../../../testing/launch.mjs';
import { choose, pixel, probe, sample, tone, workFolder } from './support/samples.mjs';

const folder = workFolder();
const videos = join(folder, 'vídeos');
const output = join(folder, 'prontos');
mkdirSync(videos);
mkdirSync(output);
const red = sample(join(videos, 'vermelho.mp4'), { color: 'red', seconds: 3 });
// Chromium does not play this one.
const old = sample(join(videos, 'câmera antiga.avi'), { color: 'blue', seconds: 2, video: ['-c:v', 'mpeg4', '-q:v', '3'] });
const song = tone(join(folder, 'música.mp3'), 1);
const profile = fakeProfile({});
const saved = () => readdirSync(join(profile.dataOf('video'), 'projetos')).map((name) => JSON.parse(readFileSync(join(profile.dataOf('video'), 'projetos', name), 'utf8')).project);

async function open() {
  const launched = await launchApp('video', profile);
  launched.page.setDefaultTimeout(30_000);
  await launched.page.getByRole('button', { name: 'Editar', exact: true }).click();
  return launched;
}

/** The colour near the middle of the stage, as the user sees it. */
const seen = async (page) => {
  const path = join(folder, 'tela.png');
  await page.locator('.stage').screenshot({ path });
  return pixel(path, 0, 'iw/2', 'ih/3');
};
const until = async (page, what, check) => {
  for (const limit = Date.now() + 20_000; !(await check()); await page.waitForTimeout(50)) if (Date.now() > limit) throw new Error(`Esperando: ${what}`);
};
const isRed = ([r, , b]) => r > 180 && b < 90;
const isBlue = ([r, , b]) => b > 180 && r < 90;
const isWhite = (color) => Math.min(...color) > 170;

let { app, page, errors, close } = await open();
const clips = () => page.getByRole('list', { name: 'Trechos' }).getByRole('listitem');
const position = () => page.getByLabel('Posição').innerText();
try {
  await choose(app, red, old);
  await page.getByRole('button', { name: 'Escolher vídeos' }).click();
  await clips().nth(1).waitFor();
  await until(page, 'o vermelho', async () => isRed(await seen(page)));
  assert.equal(await page.getByText('/ 0:05,00').count(), 1);
  // The second one shows through its light copy.
  await page.keyboard.press('End');
  await until(page, 'o azul', async () => isBlue(await seen(page)));
  console.log('ok abre dois vídeos, um deles por uma cópia leve');

  // Plays through the cut without stopping.
  await page.keyboard.press('Home');
  await page.keyboard.press('Space');
  const started = Date.now();
  await until(page, 'passar para o segundo', async () => (await position()) > '0:03,20');
  assert.ok(isBlue(await seen(page)));
  await page.getByRole('button', { name: 'Tocar a prévia' }).waitFor();
  const took = (Date.now() - started) / 1000;
  assert.equal(await position(), '0:05,00');
  assert.ok(took > 4.5 && took < 8, `levou ${took} s para tocar 5 s`);
  console.log(`ok toca do começo ao fim, passando pelo corte (${took.toFixed(1)} s)`);

  // Louder than the file: the sound goes another way, and the picture has to go on.
  await clips().first().getByRole('button').click();
  await page.getByRole('slider', { name: 'Volume' }).fill('2');
  await page.keyboard.press('Home');
  await page.keyboard.press('Space');
  await until(page, 'tocar mais alto', async () => (await position()) > '0:01,00');
  await page.keyboard.press('Space');
  await page.keyboard.press('Control+z');
  await page.keyboard.press('Escape');
  console.log('ok toca com o volume acima do normal');

  // Cuts the first in 1 and 2 seconds and takes away the beginning.
  await page.keyboard.press('Home');
  await page.keyboard.press('Shift+ArrowRight');
  await page.keyboard.press('s');
  assert.equal(await clips().count(), 3);
  await clips().first().getByRole('button').click();
  await page.keyboard.press('Delete');
  assert.equal(await clips().count(), 2);
  await page.keyboard.press('Control+z');
  assert.equal(await clips().count(), 3);
  await page.keyboard.press('Control+y');
  assert.equal(await clips().count(), 2);
  console.log('ok divide, apaga, desfaz e refaz');

  // Drags the second to the beginning.
  const [first, second] = [await clips().nth(0).boundingBox(), await clips().nth(1).boundingBox()];
  await page.mouse.move(second.x + second.width / 2, second.y + 20);
  await page.mouse.down();
  await page.mouse.move(first.x + 10, second.y + 20, { steps: 8 });
  await page.mouse.up();
  await page.waitForFunction(() => document.querySelector('.clip-track .clip-body')?.getAttribute('aria-label')?.includes('antiga'));
  // And trims it by its edge.
  const edge = await page.locator('.edge[data-side="end"]').boundingBox();
  const block = await clips().nth(0).boundingBox();
  await page.mouse.move(edge.x + 4, edge.y + 20);
  await page.mouse.down();
  await page.mouse.move(edge.x + 4 - block.width / 2, edge.y + 20, { steps: 8 });
  await page.mouse.up();
  await page.getByLabel('Termina em').fill('1');
  await page.keyboard.press('Enter');
  await page.getByText('/ 0:03,00').waitFor();
  console.log('ok reordena arrastando e apara pela ponta');

  await page.getByRole('button', { name: '2×', exact: true }).click();
  await page.getByText('/ 0:02,50').waitFor();
  await page.getByRole('button', { name: 'Girar para a direita' }).click();
  await page.keyboard.press('Home');
  // The turned one stands in the middle, with black at its sides.
  await until(page, 'o azul girado', async () => isBlue(await seen(page)));
  await page.getByRole('button', { name: 'Recortar' }).click();
  const corner = await page.locator('.crop-corner[data-corner="se"]').boundingBox();
  await page.mouse.move(corner.x + 9, corner.y + 9);
  await page.mouse.down();
  await page.mouse.move(corner.x - 40, corner.y - 80, { steps: 5 });
  await page.mouse.up();
  await page.screenshot({ path: join(shots, 'video-recorte.png') });
  await page.getByRole('button', { name: '16:9' }).click();
  await page.getByRole('button', { name: 'Concluir' }).click();
  assert.equal(saved().length, 1);
  console.log('ok velocidade, giro e recorte');

  await page.getByRole('button', { name: 'Texto', exact: true }).click();
  await page.getByLabel('O que diz').fill('Olá, "Zé"!\n100% : ção 🎬');
  await page.getByLabel('Some em').fill('0,5');
  await page.keyboard.press('Enter');
  await page.getByLabel('Tamanho').fill('0.3');
  await page.getByLabel('Fundo escuro').uncheck();
  await page.getByLabel('De cima para baixo').fill('0.4');
  await choose(app, song);
  await page.getByRole('button', { name: 'Trilha', exact: true }).click();
  await page.getByText('Ela é mais curta que o vídeo').waitFor();
  await page.getByLabel('No lugar do som dos trechos').check();
  await page.screenshot({ path: join(shots, 'video-editor.png') });
  console.log('ok texto e trilha');

  await page.getByLabel('Nome do projeto').fill('Férias: 2026');
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: 'Exportar', exact: true }).click();
  await choose(app, output);
  await page.getByRole('button', { name: 'Trocar pasta' }).click();
  await page.screenshot({ path: join(shots, 'video-exportar.png') });
  await page.getByRole('button', { name: 'Exportar vídeo' }).click();
  await page.getByText(/^Pronto: Férias 2026\.mp4/).waitFor();
  assert.deepEqual(readdirSync(output), ['Férias 2026.mp4']);
  const finished = join(output, 'Férias 2026.mp4');
  const info = probe(finished);
  assert.ok(Math.abs(info.duration - 2.5) < 0.1, String(info.duration));
  assert.deepEqual({ ...info, duration: 0 }, { duration: 0, codec: 'h264', width: 640, height: 360, sound: 'aac' });
  assert.ok(isBlue(pixel(finished, 0.2, 10, 10)), 'o trecho azul vem primeiro e enche a tela');
  assert.ok(isRed(pixel(finished, 1, 320, 180)), 'o vermelho vem depois');
  // The text is really there: some of the pixels are its own.
  const line = Array.from({ length: 60 }, (_, index) => pixel(finished, 0.2, 80 + index * 8, 100));
  assert.ok(line.some(isWhite) && line.some(isBlue), 'o texto aparece');
  console.log('ok exporta o que se via na prévia');

  await page.getByText('Salvo', { exact: true }).waitFor();
  assert.deepEqual(errors, []);
  await close();

  // The videos go somewhere else while the tool is closed.
  const elsewhere = join(folder, 'outra pasta');
  renameSync(videos, elsewhere);
  ({ app, page, errors, close } = await open());
  await page.getByRole('button', { name: /^Férias: 2026/ }).click();
  await page.getByText('2 arquivos deste projeto não estão mais').waitFor();
  assert.ok(await page.getByRole('button', { name: 'Exportar', exact: true }).isDisabled());
  await page.screenshot({ path: join(shots, 'video-sumiu.png') });
  await choose(app, join(elsewhere, 'vermelho.mp4'));
  await page.getByRole('listitem').filter({ hasText: 'vermelho.mp4' }).getByRole('button', { name: 'Procurar' }).click();
  await page.getByText('não estão mais').waitFor({ state: 'hidden' });
  assert.ok(await page.getByRole('button', { name: 'Exportar', exact: true }).isEnabled());
  await until(page, 'o azul de novo', async () => isBlue(await seen(page)));
  assert.equal(await clips().count(), 2);
  // Nothing but the cuts was kept.
  const kept = readdirSync(join(profile.dataOf('video'), 'projetos'));
  assert.ok(kept.length === 1 && statSync(join(profile.dataOf('video'), 'projetos', kept[0])).size < 10_000);
  assert.deepEqual(errors, []);
  console.log('ok volta como estava e acha os vídeos que mudaram de pasta');
} catch (error) {
  await page.screenshot({ path: join(shots, 'video-falha-editor.png') }).catch(() => {});
  console.log('na tela:', (await page.locator('.app').innerText().catch(() => '?')).slice(0, 800), errors);
  throw error;
} finally {
  await close();
}
