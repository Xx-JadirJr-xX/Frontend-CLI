// Importing a hostile drawing, changing it by hand and finding it in the library.
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { fakeProfile } from '../../../testing/fake-clis.mjs';
import { launchApp, shots } from '../../../testing/launch.mjs';

const profile = fakeProfile({});
const HOSTILE = `<?xml version="1.0"?>
<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 24 24" onload="globalThis.hacked = 1">
  <script>globalThis.hacked = 1; top.hacked = 1; fetch('https://example.com/a')</script>
  <style>.a { fill: #ff0000 } @import url(https://example.com/b.css);</style>
  <foreignObject width="24" height="24"><img xmlns="http://www.w3.org/1999/xhtml" src="x" onerror="globalThis.hacked = 1"/></foreignObject>
  <image href="https://example.com/c.png" width="4" height="4"/>
  <a xlink:href="javascript:globalThis.hacked=1"><rect class="a" width="12" height="24" onclick="hacked = 1"/></a>
  <path d="M12.000001 0.000001 L 24 0 L 24 24 L 12 24 Z" fill="none" stroke="#0000ff" stroke-width="2"/>
</svg>`;

let { page, errors, close } = await launchApp('svg-icons', profile);
const requests = [];
page.context().on('request', (request) => !/^(file|data|devtools):/.test(request.url()) && requests.push(request.url()));
const code = () => page.getByLabel('Código do desenho');
try {
  await page.getByText('Nenhuma IA está pronta').waitFor({ timeout: 30_000 });
  await page.getByTestId('import-file').setInputFiles({ name: 'Logo hostil.svg', mimeType: 'image/svg+xml', buffer: Buffer.from(HOSTILE) });
  await page.getByText('o desenho foi importado sem').waitFor();
  const notice = await page.locator('.toast').innerText();
  for (const part of ['1 script', '2 ações ligadas a eventos', 'endereço', '1 trecho de HTML', '1 regra de estilo']) assert.ok(notice.includes(part), `${part} em: ${notice}`);
  await page.getByRole('button', { name: 'Fechar aviso' }).click();
  await page.waitForTimeout(500);
  assert.equal(await page.evaluate(() => globalThis.hacked), undefined);
  assert.deepEqual(requests, []);
  console.log('ok um SVG com script é limpo, nada dele roda e nada é buscado fora');

  await page.keyboard.press('Control+2');
  await code().waitFor();
  assert.doesNotMatch(await code().innerText(), /script|onload|example|foreign|javascript/i);
  assert.match(await code().innerText(), /<rect width="12" height="24" fill="#ff0000"\/>/);

  // An error shows where it is, and the last good drawing stays.
  await page.keyboard.press('Control+1');
  await page.getByLabel('Pontas').selectOption('round');
  assert.ok(await page.getByRole('button', { name: 'Desfazer' }).isEnabled());
  await page.keyboard.press('Control+2');
  await code().click();
  await page.keyboard.press('Control+End');
  await page.keyboard.type('<g>');
  await page.getByRole('button', { name: /^Linha \d+: / }).waitFor();
  assert.equal(await page.locator('.cm-problem').count(), 1);
  await page.keyboard.press('Control+1');
  assert.ok(await page.getByLabel('Trocar #ff0000').isDisabled());
  await page.screenshot({ path: join(shots, 'svg-icons-error.png') });
  await page.keyboard.press('Control+2');
  assert.match(await code().innerText(), /<g>/);
  // Nor is it lost by going back in the drawing, by the button or by the keys.
  await page.keyboard.press('Control+1');
  await page.getByLabel('Pontas').waitFor();
  assert.ok(await page.getByRole('button', { name: 'Desfazer' }).isDisabled());
  await page.locator('.canvas').click();
  await page.keyboard.press('Control+Shift+P');
  await page.getByRole('combobox', { name: 'Comandos' }).fill('Desfazer no desenho');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Control+2');
  assert.match(await code().innerText(), /<g>/);
  await page.getByRole('button', { name: 'Voltar ao último válido' }).click();
  assert.doesNotMatch(await code().innerText(), /<g>/);

  // What is typed is drawn, without what cannot be there.
  await code().click();
  await page.keyboard.press('Control+A');
  await page.keyboard.insertText('<svg viewBox="0 0 24 24"><script>globalThis.hacked = 1</script><rect width="12" height="24" fill="#ff0000"/><path d="M12.000001 0 H 24 V 24 H 12 Z" fill="none" stroke="#0000ff" stroke-width="2"/></svg>');
  await page.getByText('Fica de fora do desenho: 1 script').waitFor();
  assert.equal(await page.evaluate(() => globalThis.hacked), undefined);
  await page.getByRole('button', { name: 'Formatar' }).click();
  assert.doesNotMatch(await code().innerText(), /script/);
  console.log('ok edita o código, aponta o erro e tira o que não pode');

  await page.keyboard.press('Control+1');
  const pick = (label, value) => page.getByLabel(label).fill(value);
  await pick('Trocar #ff0000', '#00aa00');
  await pick('Trocar #00aa00', '#0000ff');
  // Now both are the same blue, and changing the first goes on changing only it.
  await page.getByLabel('Trocar #0000ff').first().fill('#112233');
  assert.equal(await page.getByLabel('Trocar #112233').count(), 1);
  assert.equal(await page.getByLabel('Trocar #0000ff').count(), 1);
  await page.getByRole('slider', { name: 'Espessura das linhas' }).fill('3');
  assert.equal(await page.getByRole('slider', { name: 'Espessura das linhas' }).inputValue(), '3');
  await page.getByLabel('Pontas').selectOption('round');
  await page.getByRole('button', { name: 'Limpar' }).click();
  await page.getByText(/^De [\d.]+ para [\d.]+ bytes, \d+% menor\.$/).waitFor();
  await page.screenshot({ path: join(shots, 'svg-icons-adjust.png') });
  await page.keyboard.press('Control+2');
  const text = await code().innerText();
  for (const part of ['#123', '#00f', 'stroke-width="3"', 'stroke-linecap="round"', '<rect ']) assert.ok(text.includes(part), `${part} em ${text}`);
  console.log('ok muda cores e linhas pelos controles e limpa');

  await page.getByLabel('Nome do desenho').fill('Meu ícone');

  // A few more ways in and around the library.
  await page.evaluate((text) => {
    const data = new DataTransfer();
    data.setData('text/plain', text);
    document.body.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true }));
  }, '<svg viewBox="0 0 8 8"><circle cx="4" cy="4" r="3"/></svg>');
  await page.waitForFunction(() => document.querySelector('.drawing-name').value === 'Desenho colado');
  await page.keyboard.press('Control+K');
  await page.getByLabel('Buscar na biblioteca').fill('icone');
  await page.getByRole('button', { name: 'Abrir Meu ícone' }).waitFor();
  assert.equal(await page.locator('.card').count(), 1);
  await page.getByRole('button', { name: 'Ações de Meu ícone' }).click();
  await page.getByRole('menuitem', { name: 'Duplicar' }).click();
  await page.waitForFunction(() => document.querySelector('.drawing-name')?.value === 'Meu ícone (cópia)');
  await page.getByRole('button', { name: 'Mais ações' }).click();
  await page.getByRole('menuitem', { name: 'Excluir' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Excluir' }).click();
  await page.getByRole('button', { name: 'Abrir Meu ícone' }).waitFor();
  await page.getByLabel('Buscar na biblioteca').fill('');
  await page.getByRole('button', { name: 'Abrir Desenho colado' }).waitFor();
  assert.equal(await page.locator('.card').count(), 2);
  await page.screenshot({ path: join(shots, 'svg-icons-library.png') });
  console.log('ok cola, busca, duplica e exclui');

  // A broken code is still there after closing.
  await page.getByRole('button', { name: 'Abrir Desenho colado' }).click();
  await page.keyboard.press('Control+2');
  await code().click();
  await page.keyboard.press('Control+End');
  await page.keyboard.type('<pela metade');
  await page.waitForTimeout(700);
  assert.equal(await page.evaluate(() => globalThis.hacked), undefined);
  assert.deepEqual(requests, []);
  assert.deepEqual(errors, []);
} finally {
  await close();
}

({ page, errors, close } = await launchApp('svg-icons', profile));
try {
  await page.getByText('Nenhuma IA está pronta').waitFor({ timeout: 30_000 });
  await page.keyboard.press('Control+K');
  await page.getByRole('button', { name: 'Abrir Desenho colado' }).click();
  await page.keyboard.press('Control+2');
  assert.match(await code().innerText(), /<pela metade/);
  console.log('ok um código pela metade continua lá depois de fechar');
} finally {
  await close();
}
