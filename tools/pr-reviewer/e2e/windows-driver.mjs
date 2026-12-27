// The driver with a real program: it opens it, sees it, uses it with the real mouse and leaves nothing behind.
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { driver, makeDriver } from '../scripts/driver.mjs';
import { newFolder } from './helpers.mjs';

makeDriver();
const folder = newFolder();
const exe = join(folder, 'alvo.exe');
execFileSync(join(process.env.SystemRoot ?? 'C:\\Windows', 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe'), ['/nologo', '/codepage:65001', '/target:winexe', '/r:System.Windows.Forms.dll,System.Drawing.dll', `/out:${exe}`, fileURLToPath(new URL('Alvo.cs', import.meta.url))], { stdio: ['ignore', 'pipe', 'pipe'] });
const [pictures, logs, data] = ['imagens', 'registros', 'dados'].map((name) => join(folder, name));
for (const path of [pictures, logs, data]) mkdirSync(path);

// Another driver, for a program that tells what it has and draws nothing.
const dark = spawn(driver, { env: { ...process.env, APPDATA: data }, windowsHide: true });
const child = spawn(driver, { env: { ...process.env, APPDATA: data }, windowsHide: true });
const waiting = new Map();
createInterface({ input: child.stdout }).on('line', (line) => {
  const told = JSON.parse(line);
  waiting.get(told.id)?.(told);
});
child.stdin.write(`${JSON.stringify({ run: `"${exe}"`, folder, pictures, logs, prefix: 'c01-' })}\n`);
let last = 0;
const ask = (what, input = {}) => {
  const id = ++last;
  const answer = new Promise((resolve) => waiting.set(id, resolve));
  child.stdin.write(`${JSON.stringify({ id, do: what, input })}\n`);
  return answer;
};
const text = async (what, input) => {
  const { content, error } = await ask(what, input);
  assert.equal(error, undefined, `${what}: ${error}`);
  return content.filter(({ type }) => type === 'text').map((part) => part.text).join('\n');
};
const refused = async (what, input, why) => assert.match((await ask(what, input)).error ?? 'aceitou', why, JSON.stringify(input));
/** The reference of what is on the screen now. */
const find = async (words) => {
  const tree = await text('ui_tree', {});
  const line = tree.split('\n').find((candidate) => candidate.includes(words));
  assert.ok(line, `${words} em:\n${tree}`);
  return { ref: /\[(e\d+)\]/.exec(line)[1], line };
};
try {
  assert.match(await text('app_launch'), /Alvo do motorista/);
  assert.match((await find('Desligado')).line, /DESABILITADO/);
  await text('ui_type', { ref: (await find('"Nome"')).ref, texto: 'Ação 100%' });
  await text('ui_click', { ref: (await find('"Salvar"')).ref });
  assert.match(await text('ui_wait', { texto: 'Salvo: Ação 100%', ms: 5000 }), /Apareceu/);
  assert.equal(readFileSync(join(data, 'Alvo', 'nome.txt'), 'utf8'), 'Ação 100%');
  await text('ui_type', { ref: (await find('"Nome"')).ref, texto: 'outro', limpar: true });
  assert.match((await find('"Nome"')).line, /valor="outro"/);
  await text('ui_keys', { teclas: 'f5' });
  await text('ui_wait', { texto: 'Recarregado', ms: 5000 });
  console.log('ok abre, digita, clica e vê o efeito');

  const shot = await ask('ui_screenshot', { nome: 'Tela inicial' });
  assert.match(shot.content[0].text, /c01-01-tela-inicial\.png/);
  assert.equal(shot.content[1].mimeType, 'image/png');
  assert.ok(existsSync(join(pictures, 'c01-01-tela-inicial.png')));
  const ratio = Number(/Contraste ([\d.]+)/.exec(await text('ui_contrast', { ref: (await find('Texto claro')).ref }))[1]);
  assert.ok(ratio > 1.2 && ratio < 2.5, String(ratio));
  assert.match(await text('ui_resize', { largura: 700, altura: 500 }), /700x500/);
  console.log('ok fotografa, mede o contraste e muda o tamanho');

  const said = createInterface({ input: dark.stdout })[Symbol.asyncIterator]();
  const darkly = async (what, input = {}) => {
    dark.stdin.write(`${JSON.stringify({ id: 1, do: what, input })}\n`);
    return JSON.parse((await said.next()).value);
  };
  dark.stdin.write(`${JSON.stringify({ run: `"${exe}" apagado`, folder, pictures, logs, prefix: 'c02-' })}\n`);
  assert.match((await darkly('app_launch')).content[0].text, /Alvo apagado/);
  assert.match((await darkly('ui_tree')).content[0].text, /Cancelar/);
  assert.match((await darkly('ui_screenshot', { nome: 'nada' })).error, /saiu em branco/);
  assert.deepEqual(readdirSync(pictures).filter((name) => name.startsWith('c02-')), []);
  dark.kill();
  console.log('ok uma foto em branco não vale como prova');

  for (const teclas of ['alt+tab', 'alt+esc', 'ctrl+esc', 'ctrl+shift+esc', 'win+r', '+']) await refused('ui_keys', { teclas }, /fora do app|não permitida|Nenhuma tecla/);
  await refused('ui_click', { ref: (await find('Desligado')).ref }, /desabilitado/);
  await refused('ui_click', { ref: 'e999' }, /não existe na última árvore/);
  await refused('ui_click', { x: -5000, y: -5000 }, /não está sobre uma janela do app/);
  console.log('ok recusa o que sai do app');

  await text('ui_click', { ref: (await find('Quebrar')).ref });
  await new Promise((resolve) => setTimeout(resolve, 800));
  const status = await text('app_status');
  assert.match(status, /App fechado[\s\S]*Código de saída do comando: 7[\s\S]*falha planejada/);
  assert.match(await text('app_launch'), /Alvo do motorista/);
  const ended = new Promise((resolve) => child.once('exit', resolve));
  child.kill();
  await ended;
  await new Promise((resolve) => setTimeout(resolve, 500));
  assert.doesNotMatch(execFileSync('tasklist', ['/FI', 'IMAGENAME eq alvo.exe']).toString(), /alvo\.exe/);
  console.log('ok conta que o app caiu, e não deixa nada aberto');
} finally {
  dark.kill();
  child.kill();
}
