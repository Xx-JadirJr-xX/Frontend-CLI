// The review of a pull request: the code by an AI that only reads it, the look by the prototype, and one verdict for both.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { addGit } from '../../../testing/fake-clis.mjs';
import { fixture, newFolder, open } from './helpers.mjs';
import { startSite } from './site.mjs';

const site = await startSite();
const repository = newFolder();
const git = (...args) => execFileSync('git', ['-c', 'user.name=Ana', '-c', 'user.email=ana@example.com', ...args], { cwd: repository });
git('init', '-q', '-b', 'main');
writeFileSync(join(repository, 'total.js'), 'export const total = (a, b) => a + b;\n');
git('add', '.');
git('commit', '-qm', 'Começo');
git('switch', '-qc', 'troca');
writeFileSync(join(repository, 'total.js'), 'export const total = (a, b) => a - b;\n');
git('commit', '-qam', 'Troca o <b>total</b>');

/** Runs inside the fake CLI. */
const answer = (prompt) => {
  const json = (value) => `\`\`\`json\n${JSON.stringify(value)}\n\`\`\``;
  if (prompt.includes('Entenda este PR')) return json({ summary: 'Muda o cálculo do total.', impact: 'low', behaviors: [], screens: [], risks: [] });
  if (prompt.includes('só a lente “Lógica”')) return json({ findings: [{ severity: 'high', title: 'O total subtrai', file: 'total.js', line: 1, scenario: '2 e 1 dão 1.', evidence: 'a - b', fix: 'Use +.' }], unreviewed: [] });
  if (prompt.includes('só a lente “Interface”')) return json({ findings: [{ severity: 'medium', title: 'Botão sem nome', file: 'total.js', line: 1, scenario: 'x', evidence: 'x', fix: 'x' }], unreviewed: [] });
  if (prompt.includes('só a lente')) return json({ findings: [], unreviewed: [] });
  if (prompt.includes('Verifique estes achados')) return json({ results: ['A01', 'A02'].map((id) => ({ id, verdict: new RegExp(`"id": "${id}",\\s+"severity": "high"`).test(prompt) ? 'confirmed' : 'refuted', reason: 'Conferido.', duplicate_of: '' })) });
  return json({ summary: 'Mudou.', findings: [], others: [] });
};
const { app, page, errors, close, call, choosing, create, failed, profile, shot } = await open({ ai: { provider: 'codex', answer }, prepare: addGit });
try {
  await create(fixture('canvas'), `${site.address}/pedidos`);
  await page.reload();
  await page.getByRole('button', { name: 'Revisar uma PR' }).click();
  await page.getByRole('button', { name: 'Continuar' }).click();
  await page.getByText('Escreva o endereço da PR no GitHub').waitFor();
  await page.getByText('Dois branches do Git').click();
  await choosing(repository);
  await page.getByRole('button', { name: 'Escolher pasta' }).click();
  await page.getByLabel('Branch com a mudança').fill('troca');
  await shot('pull-new');
  await page.getByRole('button', { name: 'Continuar' }).click();
  const begin = page.getByRole('button', { name: /^Revisar( de novo)?$/ }).and(page.locator(':enabled'));
  await begin.click();
  await page.getByText(/Abra a Dev Workstation 0\.4\.0/).waitFor();
  mkdirSync(join(profile.root, 'agent'));
  for (const name of ['link.cmd', 'link']) writeFileSync(join(profile.root, 'agent', name), '');

  // Only the code: what was found rejects it, and the look is said to be missing.
  await begin.click();
  const verdict = page.locator('.pull-verdict');
  await verdict.getByRole('heading', { name: 'Reprovar' }).waitFor();
  assert.match(await verdict.innerText(), /O total subtrai/);
  assert.equal(await page.locator('.pull details').count(), 1);
  await page.getByText('1 achado foi refutado na conferência').waitFor();
  await page.getByText('O visual não foi revisado.').waitFor();
  assert.equal(git('status', '--short').toString(), '');
  console.log('ok código revisado e conferido, sem tocar na pasta');

  // With the prototype, both.
  site.broken = true;
  await page.getByLabel(/^Revisão com o protótipo/).selectOption({ label: 'Loja' });
  await begin.click();
  await page.getByRole('button', { name: /^Ver as diferenças em/ }).waitFor();
  await verdict.waitFor();
  assert.ok(await page.locator('li[data-verdict="different"]').count() >= 1);
  assert.match(await page.locator('.pull').innerText(), /O total subtrai[\s\S]*Lista de pedidos/);
  await page.locator('.pull summary').click();
  await page.getByText('2 e 1 dão 1.').waitFor();
  await shot('pull');
  console.log('ok código e visual em um veredito só');

  const file = join(profile.root, 'pr.html');
  await app.evaluate(({ dialog }, path) => {
    dialog.showSaveDialog = async () => ({ filePath: path });
  }, file);
  await page.getByRole('button', { name: 'HTML' }).click();
  await page.getByText(/^Relatório salvo/).waitFor();
  const html = readFileSync(file, 'utf8');
  for (const wanted of ['Reprovar', 'O total subtrai', '&#60;b&#62;total', 'data:image/png', 'Lista de pedidos']) assert.ok(html.includes(wanted), wanted);
  assert.ok(!html.includes('Botão sem nome'));

  // It is still there after the program is read again, and the prototype is one click away.
  await page.reload();
  await page.getByRole('button', { name: /^Troca o/ }).click();
  await verdict.getByRole('heading', { name: 'Reprovar' }).waitFor();
  await page.getByRole('button', { name: /^Ver as diferenças em/ }).click();
  await page.getByRole('heading', { name: 'Lista de pedidos' }).waitFor();
  await page.keyboard.press('Alt+Home');
  const [{ id }] = await call('listPulls');
  await assert.rejects(call('commentPull', id), /Só uma PR do GitHub/);
  await assert.rejects(call('createPull', { source: { address: 'https://exemplo.com/a/b/pull/1' }, projectId: null }), /Use o endereço da PR/);
  await assert.rejects(call('createPull', { source: { choice: 'inventado', base: 'main', head: '--output=x' }, projectId: null }));
  assert.ok(existsSync(repository));
  await page.setViewportSize({ width: 760, height: 620 }).catch(() => {});
  await page.getByRole('button', { name: /^Troca o/ }).click();
  await verdict.waitFor();
  assert.ok(await page.evaluate(() => document.querySelector('.pull').scrollWidth <= document.querySelector('.pull').clientWidth));
  await shot('pull-narrow');
  assert.deepEqual(errors, []);
  console.log('ok relatório, volta e janela pequena');
} catch (error) {
  await failed(error, 'pull');
} finally {
  site.close();
  await close();
}
