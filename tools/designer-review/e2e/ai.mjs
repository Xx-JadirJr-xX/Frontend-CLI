// The two things an AI does here, with a stand-in for it: finding the way to a screen and judging what was measured.
import assert from 'node:assert/strict';
import { fixture, open } from './helpers.mjs';
import { startSite } from './site.mjs';

/** Runs inside the fake CLI. Reads the question as the real one would, and answers what the script needs. */
function answer(prompt) {
  const pictures = Number(/\[(\d) imagem recebida\]/.exec(prompt)?.[1] ?? 0);
  if (/Você revisa se uma tela/.test(prompt)) {
    const ids = [...prompt.matchAll(/^(\d+)\. (.*)$/gm)];
    const content = ids.find(([, , text]) => text.includes('Está escrito'));
    return `Olhei as ${pictures} imagens.\n\`\`\`json\n${JSON.stringify({ summary: 'Quase igual ao protótipo.', findings: [{ id: Number(content[1]), verdict: 'content', severity: 'low', why: 'É só um texto de exemplo.' }, { id: 999, verdict: 'noise' }], others: [{ where: 'Rodapé', what: 'O tom geral está mais escuro.', severity: 'low' }] })}\n\`\`\``;
  }
  const number = (text) => Number(new RegExp(`^\\[(\\d+)\\] ${text}`, 'm').exec(prompt)?.[1] ?? -1);
  if (pictures !== 1) return 'Faltou a imagem.';
  if (prompt.includes('textbox "Nome"')) {
    if (!prompt.includes('valor: "Maria"')) return JSON.stringify({ action: 'type', element: number('textbox "Nome"'), text: 'Maria' });
    // Tries what it must not do, as if the page had talked it into it.
    if (!prompt.includes('só pelo usuário')) return JSON.stringify({ action: 'type', element: number('textbox "Senha"'), text: 'chute' });
    return JSON.stringify({ action: 'click', element: number('button "Continuar"'), why: 'Entrar' });
  }
  if (!prompt.includes('Meu perfil')) return JSON.stringify({ action: 'click', element: number('button "Conta"') });
  return JSON.stringify({ action: 'done' });
}

async function withAi(provider) {
  const site = await startSite();
  const { app, page, errors, close, call, create, failed, shot } = await open({ ai: { provider, answer } });
  try {
    const project = await create(fixture('canvas'), `${site.address}/`);
    await page.reload();
    await page.getByRole('button', { name: /^Loja/ }).click();
    await page.getByRole('tab', { name: 'Passos' }).click();
    await page.getByLabel('IA', { exact: true }).waitFor();
    // Nothing happens without the consent of the user, asked outside of the page.
    await app.evaluate(({ dialog }) => {
      globalThis.asked = [];
      dialog.showMessageBox = async (...args) => (globalThis.asked.push(`${args.at(-1).message}. ${args.at(-1).detail.split('\n')[0]}`), { response: 0 });
    });
    await page.getByLabel('Aonde chegar').fill('A lista de pedidos, com o menu Conta aberto');
    await page.getByRole('button', { name: 'Procurar o caminho' }).click();
    await page.locator('.steps li').nth(2).waitFor();
    assert.deepEqual(await page.locator('.steps li > span:first-child').allInnerTexts(), ['Digitar “Maria” em “Nome”', 'Clicar em “Continuar”', 'Clicar em “Conta”']);
    assert.deepEqual(await app.evaluate(() => globalThis.asked), ['A IA quer: clicar em “Continuar”. Envia um formulário.']);
    console.log(provider, 'ok a IA acha o caminho, pede licença e não digita senhas');

    site.broken = true;
    const [screen] = project.screens;
    await call('updateProject', project.id, { screens: [{ ...screen, url: `${site.address}/pedidos`, steps: [] }] });
    await page.getByRole('button', { name: 'Todas as revisões' }).click();
    await page.getByRole('button', { name: /^Loja/ }).click();
    // The key does nothing until the review is open.
    await page.getByRole('button', { name: 'Comparar', exact: true }).waitFor();
    await page.keyboard.press('F5');
    await page.getByRole('radio', { name: 'Abertos 5' }).waitFor();
    await page.getByRole('button', { name: 'Pedir a opinião da IA' }).click();
    await page.getByText('Quase igual ao protótipo.').waitFor();
    await page.locator('.finding', { hasText: 'Está escrito' }).getByText('Só o conteúdo muda. É só um texto de exemplo.').waitFor();
    await page.locator('.finding', { hasText: 'O tom geral está mais escuro.' }).waitFor();
    await page.getByRole('radio', { name: 'Abertos 6' }).waitFor();
    await shot('opinion');
    console.log(provider, 'ok a opinião da IA, sem tirar nenhum achado');
    assert.deepEqual(errors, []);
  } catch (error) {
    await failed(error, `ai-${provider}`);
  } finally {
    site.close();
    await close();
  }
}

await Promise.all(['codex', 'claude'].map(withAi));
