// Drives whole conversations through the interface, with a scripted Codex.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fakeProfile } from '../../../testing/fake-clis.mjs';
import { launchApp, shots } from '../../../testing/launch.mjs';

const { app, page, errors, close } = await launchApp('ia-desktop', fakeProfile({ codex: readFileSync(new URL('../../../testing/fake-codex.cjs', import.meta.url), 'utf8') }));
page.setDefaultTimeout(60_000);
const reply = (response) => app.evaluate(({ dialog }, value) => (dialog.showMessageBox = async () => ({ response: value })), response);
const status = (text) => page.locator('.session-status', { hasText: text }).waitFor();
const say = async (text) => {
  await page.getByLabel('Mensagem', { exact: true }).fill(text);
  await page.keyboard.press('Enter');
};
const request = page.getByTestId('request');

try {
  await app.evaluate(({ dialog }, folder) => (dialog.showOpenDialog = async () => ({ filePaths: [folder] })), tmpdir());
  await page.getByRole('radio', { name: 'Codex' }).and(page.locator(':checked')).waitFor();
  // Declining to trust the folder leaves none chosen.
  await reply(1);
  await page.getByRole('button', { name: 'Escolher pasta' }).click();
  await page.waitForTimeout(500);
  await page.getByRole('button', { name: 'Escolher pasta' }).waitFor();
  await reply(0);
  await page.getByRole('button', { name: 'Escolher pasta' }).click();
  await page.getByLabel('Modelo').selectOption('modelo-a');
  await page.getByLabel('Esforço').selectOption('low');

  await page.getByLabel('Tarefa').fill('Crie um arquivo');
  await page.screenshot({ path: join(shots, 'new-session.png') });
  await page.getByRole('button', { name: 'Iniciar' }).click();
  await status('Aguardando você');
  assert.match(await request.innerText(), /quer alterar um arquivo[\s\S]*ola\.txt[\s\S]*\+oi/);
  await page.screenshot({ path: join(shots, 'approval.png') });
  await request.getByRole('button', { name: 'Permitir', exact: true }).click();
  await status('Concluída');
  await page.getByText('Criei o arquivo ola.txt.').waitFor();
  assert.match((await page.getByTestId('usage').innerText()).replaceAll('\u00a0', ' '), /Contexto 12%[\s\S]*12 mil de entrada[\s\S]*5 horas: 37%/);
  console.log('ok aprovação');

  await say('Crie outro arquivo');
  await request.getByRole('button', { name: 'Recusar' }).click();
  await page.getByText('Certo, não criei o arquivo.').waitFor();
  await page.getByText('Recusado', { exact: true }).waitFor();
  console.log('ok recusa');

  await say('Faça uma pergunta');
  assert.ok(await request.getByRole('button', { name: 'Responder' }).isDisabled());
  await page.screenshot({ path: join(shots, 'question.png') });
  await request.getByLabel('Outra resposta').check();
  await request.getByRole('textbox').fill('Por volume');
  await request.getByRole('button', { name: 'Responder' }).click();
  await page.getByText('Vou calcular por volume.').waitFor();
  console.log('ok pergunta');

  await say('Responda num instante');
  await page.getByText('Resposta imediata.').waitFor();
  await say('E agora?');
  await page.getByText('Você disse: E agora?').waitFor();
  console.log('ok turno que termina antes da resposta');

  // A screenshot from the clipboard, and a file that is only pointed to.
  const paste = (type, data) =>
    page.getByLabel('Mensagem').evaluate(
      (field, [mime, bytes]) => {
        const transfer = new DataTransfer();
        transfer.items.add(new File([new Uint8Array(bytes)], 'image.png', { type: mime }));
        field.dispatchEvent(new ClipboardEvent('paste', { clipboardData: transfer, bubbles: true, cancelable: true }));
      },
      [type, data],
    );
  await paste('image/png', [...readFileSync(new URL('../assets/icon.png', import.meta.url))]);
  await page.locator('.composer .attachments img').waitFor();
  await page.getByLabel('Mensagem').fill('Veja este print');
  await page.screenshot({ path: join(shots, 'attachment.png') });
  await page.keyboard.press('Enter');
  await page.getByText('Você disse: Veja este print [1 imagem recebida]').waitFor();
  await page.locator('.message-user img').waitFor();
  assert.equal(await page.locator('.composer .attachments').count(), 0);
  await paste('image/png', [1, 2, 3]);
  await page.getByText('não é uma imagem').waitFor();
  await page.getByRole('button', { name: 'Fechar aviso' }).click();
  console.log('ok anexos');

  const message = page.getByLabel('Mensagem');
  await message.pressSequentially('/rev');
  await page.getByRole('option', { name: '/revisar-pr' }).waitFor();
  assert.equal(await page.getByRole('option').filter({ hasText: 'desligada' }).count(), 0);
  // A slow machine takes long to draw. What is typed meanwhile still goes after the command.
  await page.evaluate(() => {
    const [draw, held] = [window.requestAnimationFrame, []];
    window.requestAnimationFrame = (then) => held.push(then);
    window.drawAgain = () => {
      window.requestAnimationFrame = draw;
      for (const then of held) then(performance.now());
    };
  });
  await page.keyboard.press('Tab');
  await message.press('4');
  await page.evaluate(() => window.drawAgain());
  await message.press('2');
  await page.keyboard.press('Enter');
  await page.getByText('Você disse: skill revisar-pr: $revisar-pr 42').waitFor();
  await say('/compact');
  await page.getByText('O histórico foi resumido para liberar contexto.').waitFor();
  await status('Concluída');
  await say('/compact agora');
  await page.getByText('não aceita texto nem anexos').waitFor();
  assert.equal(await message.inputValue(), '/compact agora');
  assert.equal(await page.locator('.message-user', { hasText: '/compact agora' }).count(), 0);
  console.log('ok comandos');

  await say('Algo demorado');
  await status('Trabalhando');
  await page.getByRole('button', { name: 'Parar' }).click();
  await status('Concluída');
  await page.getByText('Interrompido', { exact: true }).waitFor();
  console.log('ok interrupção');

  await page.reload();
  await page.locator('.session-link:has(.status-dot)').click();
  await page.getByText('Vou calcular por volume.').waitFor();
  await page.emulateMedia({ colorScheme: 'light' });
  await page.screenshot({ path: join(shots, 'chat-light.png') });
  console.log('ok recarregar a janela');

  await say('Simule uma queda');
  await status('Encerrada');
  await page.getByText('falha simulada').waitFor();
  await say('Ainda está aí?');
  await page.getByText('Você disse: Ainda está aí?').waitFor();
  await status('Concluída');
  console.log('ok retomada depois da queda do CLI');

  // A new conversation starts a new CLI process.
  await page.getByRole('button', { name: 'Nova conversa' }).click();
  await page.getByLabel('Tarefa').fill('olá');
  await page.keyboard.press('Enter');
  await page.getByText('Você disse: olá').waitFor();
  console.log('ok novo início');
  assert.deepEqual(errors, []);
} catch (error) {
  await page.screenshot({ path: join(shots, 'chat-failure.png') });
  throw error;
} finally {
  await close();
}
