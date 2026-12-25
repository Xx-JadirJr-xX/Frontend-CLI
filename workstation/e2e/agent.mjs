// The connection of the agents: the CLIs run the bridge, which opens the tool, takes the requests to it and speaks MCP.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { fakeProfile } from '../../testing/fake-clis.mjs';
import { cleanEnv, launchApp, shots } from '../../testing/launch.mjs';

const source = (file) => readFileSync(new URL(`../../${file}`, import.meta.url), 'utf8');

/** A tool that answers agents. */
const tool = `
  const { app } = require('electron');
  const { mkdirSync, writeFileSync } = require('node:fs');
  const root = app.commandLine.getSwitchValue('workstation-root');
  // As every tool does. The usual place does not exist in the profile of a test.
  app.setPath('userData', root + '/data/ai-compare');
  const pipe = '\\\\\\\\.\\\\pipe\\\\prova-' + process.pid;
  app.whenReady().then(() => {
    require('node:net').createServer((socket) => {
      let agent;
      require('node:readline').createInterface({ input: socket }).on('line', (line) => {
        const told = JSON.parse(line);
        if (!agent) return told.key === 'chave' ? (agent = told.agent) : socket.destroy();
        const say = (answer) => socket.write(JSON.stringify({ id: told.id, ...answer }) + '\\n');
        if (told.action === 'leave') return app.exit();
        if (told.action === 'fail') return say({ error: 'Não deu.' });
        say({ content: [{ type: 'text', text: agent + ' disse ' + told.input.words + ' em ' + process.env.ELECTRON_RUN_AS_NODE }] });
      });
      socket.on('error', () => {});
    }).listen(pipe, () => {
      mkdirSync(root + '/running', { recursive: true });
      writeFileSync(root + '/running/ai-compare.json', JSON.stringify({ pid: process.pid, activity: null, door: { pipe, key: 'chave' } }));
    });
  });`;
const input = { type: 'object', properties: { words: { type: 'string' } }, additionalProperties: false };
const action = (name) => ({ name, title: name, description: `Faz ${name}.`, input, readOnly: name === 'say' });

// With an accent and a space, as in the folders of many people.
const profile = fakeProfile({ codex: source('testing/fake-codex.cjs'), claude: source('testing/fake-claude.cjs') });
const root = join(profile.root, 'João da Silva');
const tools = join(profile.root, 'ferramentas de João');
const folder = join(tools, 'ai-compare', 'out');
mkdirSync(join(folder, 'main'), { recursive: true });
writeFileSync(join(folder, 'main', 'index.js'), tool);
writeFileSync(join(folder, 'agent.json'), JSON.stringify({ v: 1, instructions: 'Use com calma.', actions: ['say', 'fail', 'leave'].map(action) }));

const { page, errors, close } = await launchApp('workstation', { ...profile, root }, [`--tools=${tools}`]);
try {
  await page.getByRole('button', { name: 'Ambiente' }).click();
  for (const [id, name] of [['claude', 'Claude'], ['codex', 'Codex']]) {
    const link = page.getByTestId(`agent-link-${id}`);
    await link.getByText('Desconectado').waitFor({ timeout: 15_000 });
    await link.getByRole('button', { name: `Conectar o ${name}` }).click();
    await link.getByText('Conectado', { exact: true }).waitFor();
  }
  await page.screenshot({ path: join(shots, 'workstation-agent.png') });
  const [command, ...args] = JSON.parse(readFileSync(join(profile.env.USERPROFILE, 'claude-mcp.json'), 'utf8'))['dev-workstation'];
  assert.deepEqual([command, ...args], process.platform === 'win32' ? ['cmd', '/d', '/c', join(root, 'agent', 'link.cmd')] : [join(root, 'agent', 'link')]);
  const [{ transport }] = JSON.parse(readFileSync(join(profile.env.USERPROFILE, 'mcp.json'), 'utf8'));
  assert.deepEqual([transport.command, ...transport.args], [command, ...args]);
  console.log('ok conectado aos dois CLIs');

  const bridge = spawn(command, args, { env: cleanEnv(profile.env), stdio: ['pipe', 'pipe', 'inherit'], windowsHide: true });
  const gone = new Promise((done) => bridge.once('exit', done));
  const waiting = new Map();
  createInterface({ input: bridge.stdout }).on('line', (line) => {
    const told = JSON.parse(line);
    waiting.get(told.id)(told);
  });
  let last = 0;
  const ask = (method, params = {}) => new Promise((done) => {
    waiting.set((last += 1), done);
    bridge.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id: last, method, params })}\n`);
  });
  const use = async (name, given = {}) => (await ask('tools/call', { name, arguments: given })).result;

  const { result: hello } = await ask('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'claude-code', version: '1' } });
  assert.equal(hello.protocolVersion, '2025-06-18');
  assert.match(hello.instructions, /## AI Compare\nUse com calma\./);
  bridge.stdin.write('{"jsonrpc":"2.0","method":"notifications/initialized"}\n');
  const { result: { tools: offered } } = await ask('tools/list');
  assert.deepEqual(offered.map(({ name, annotations }) => [name, annotations.readOnlyHint]), [['ai_compare_say', true], ['ai_compare_fail', false], ['ai_compare_leave', false], ['wait', true]]);
  // The tool was closed until now, and opens as Electron.
  assert.deepEqual(await use('ai_compare_say', { words: 'olá' }), { content: [{ type: 'text', text: 'Claude Code disse olá em undefined' }] });
  assert.deepEqual(await use('ai_compare_fail'), { content: [{ type: 'text', text: 'Não deu.' }], isError: true });
  assert.match((await use('ai_compare_leave')).content[0].text, /foi fechada/);
  assert.match((await use('ai_compare_say', { words: 'de novo' })).content[0].text, /disse de novo/);
  assert.equal((await use('nada')).isError, true);
  assert.equal((await ask('nada')).error.code, -32601);
  await use('ai_compare_leave');
  bridge.stdin.end();
  await gone;
  console.log('ok a ferramenta abre quando o agente precisa, e a ponte termina com o CLI');

  await page.getByRole('button', { name: 'Desconectar o Claude' }).click();
  await page.getByTestId('agent-link-claude').getByText('Desconectado').waitFor();
  assert.deepEqual(JSON.parse(readFileSync(join(profile.env.USERPROFILE, 'claude-mcp.json'), 'utf8')), {});
  assert.deepEqual(errors, []);
  console.log('ok desconectado');
} catch (error) {
  await page.screenshot({ path: join(shots, 'workstation-agent-failure.png') }).catch(() => {});
  throw error;
} finally {
  await close();
}
