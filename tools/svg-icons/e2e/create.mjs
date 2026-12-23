// Creating with an AI, changing in words, and finding everything again after closing.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fakeProfile } from '../../../testing/fake-clis.mjs';
import { launchApp, shots } from '../../../testing/launch.mjs';

const profile = fakeProfile({ codex: readFileSync(new URL('./fake-codex.cjs', import.meta.url), 'utf8') });
const prompts = () => readFileSync(join(profile.env.USERPROFILE, 'prompts.jsonl'), 'utf8').trim().split('\n').map((line) => JSON.parse(line));
const PIXEL = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

let { page, errors, close } = await launchApp('svg-icons', profile);
try {
  await page.getByRole('heading', { name: 'Descreva um ícone' }).waitFor({ timeout: 30_000 });
  const create = page.getByRole('button', { name: 'Criar', exact: true }).last();
  await page.getByRole('combobox', { name: 'Modelo' }).waitFor();
  assert.ok(await create.isDisabled());

  // A picture to redraw, next to the words.
  await page.getByTestId('reference-file').setInputFiles({ name: 'rascunho.png', mimeType: 'image/png', buffer: PIXEL });
  await page.getByText('rascunho.png').waitFor();
  await page.getByLabel('O que desenhar').fill('Uma casa');
  await page.getByRole('combobox', { name: 'Esforço' }).selectOption('low');
  await page.keyboard.press('Control+N');
  await page.getByLabel('O que desenhar').press('Control+Enter');

  // The first is here while the second is still being drawn.
  const working = page.getByRole('region', { name: 'Desenhando: Uma casa' });
  await working.getByRole('button', { name: 'Casa simples' }).waitFor();
  assert.equal(await working.locator('.waiting').count(), 1);
  await page.screenshot({ path: join(shots, 'svg-icons-creating.png') });
  const creation = page.getByRole('region', { name: 'Uma casa', exact: true });
  await creation.getByRole('button', { name: 'Casa com porta' }).waitFor();
  assert.equal(prompts()[0].images, 1);
  // The AI has only what is in the question.
  assert.deepEqual(prompts()[0].environments, []);
  assert.match(prompts()[0].prompt, /Desenhe em SVG: Uma casa[\s\S]*Faça 2 variações/);
  console.log('ok cria variações, com imagem de referência, e mostra cada uma quando fica pronta');

  // Nothing of the script that came along.
  const sources = await page.locator('img').evaluateAll((images) => images.map(({ src }) => decodeURIComponent(src)));
  assert.ok(sources.some((source) => source.startsWith('data:image/svg+xml')));
  assert.ok(sources.every((source) => !/script|onclick|hacked/.test(source)));
  assert.equal(await page.evaluate(() => globalThis.hacked), undefined);
  console.log('ok o script que veio com o desenho não chega à tela');

  await creation.getByRole('button', { name: 'Casa simples' }).click();
  await page.getByLabel('O que mudar').fill('mais fino');
  await page.getByRole('button', { name: 'Mudar', exact: true }).click();
  await page.getByRole('slider', { name: 'Espessura das linhas' }).waitFor();
  await page.waitForFunction(() => document.querySelector('input[aria-label="Espessura das linhas"]').value === '1');
  assert.equal(await page.getByLabel('O que mudar').inputValue(), '');
  await page.getByRole('button', { name: 'Desfazer' }).click();
  await page.waitForFunction(() => document.querySelector('input[aria-label="Espessura das linhas"]').value === '2');
  await page.keyboard.press('Control+Shift+Z');
  await page.waitForFunction(() => document.querySelector('input[aria-label="Espessura das linhas"]').value === '1');
  console.log('ok muda em palavras, desfaz e refaz');

  await page.getByLabel('O que mudar').fill('demore bastante');
  await page.keyboard.press('Control+Enter');
  await page.getByText('A IA está mudando o desenho').waitFor();
  assert.ok(await page.getByRole('slider', { name: 'Espessura das linhas' }).isDisabled());
  await page.getByRole('button', { name: 'Cancelar' }).click();
  await page.getByText('Cancelado.').waitFor();
  assert.equal(await page.getByLabel('O que mudar').inputValue(), 'demore bastante');
  console.log('ok cancela um pedido sem perder o texto dele');

  await page.keyboard.press('Control+N');
  await page.getByLabel('O que desenhar').fill('nada');
  await create.click();
  await page.getByText('A IA respondeu sem nenhum desenho').waitFor();
  await page.getByLabel('O que desenhar').fill('demore');
  await create.click();
  await page.getByRole('region', { name: 'Desenhando: demore' }).getByRole('button', { name: 'Cancelar' }).click();
  await page.getByText('Cancelado.').waitFor();
  assert.equal(await page.locator('.creation').count(), 1);
  // Whatever could not be saved would be told here.
  assert.deepEqual(await page.locator('.toast').allInnerTexts(), []);
  assert.deepEqual(errors, []);
} finally {
  await close();
}

({ page, errors, close } = await launchApp('svg-icons', profile));
try {
  const creation = page.getByRole('region', { name: 'Uma casa', exact: true });
  await creation.getByRole('button', { name: 'Casa com porta' }).waitFor({ timeout: 30_000 });
  assert.equal(await page.getByLabel('O que desenhar').inputValue(), 'demore');
  await page.keyboard.press('Control+K');
  await page.getByRole('button', { name: 'Abrir Casa simples' }).click();
  assert.equal(await page.getByRole('slider', { name: 'Espessura das linhas' }).inputValue(), '1');
  assert.equal(await page.getByLabel('O que mudar').inputValue(), 'demore bastante');
  await page.getByRole('button', { name: 'Desfazer' }).click();
  await page.waitForFunction(() => document.querySelector('input[aria-label="Espessura das linhas"]').value === '2');
  console.log('ok ao abrir de novo, tudo está lá, com os passos de desfazer');

  await page.getByRole('button', { name: 'Voltar' }).click();
  await page.getByRole('button', { name: 'Criar', exact: true }).first().click();
  await creation.getByRole('button', { name: 'Apagar esta criação' }).click();
  await page.getByText('Um desenho que não está na biblioteca será apagado.').waitFor();
  await page.getByRole('dialog').getByRole('button', { name: 'Apagar' }).click();
  await creation.waitFor({ state: 'detached' });
  await page.keyboard.press('Control+K');
  await page.getByRole('button', { name: 'Abrir Casa simples' }).waitFor();
  console.log('ok apagar uma criação mantém o que está na biblioteca');
  assert.deepEqual(errors, []);
} finally {
  await close();
}
