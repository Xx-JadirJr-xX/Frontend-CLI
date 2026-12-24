// A stand-in for the Codex CLI that follows a script, chosen by words in the prompt.
const args = process.argv.slice(2);
if (args.includes('--version')) return console.log('codex-cli 0.166.0');
if (args[0] === 'mcp') {
  // Kept in a file, as the real one does.
  const fs = require('node:fs');
  const file = require('node:path').join(process.env.USERPROFILE, 'mcp.json');
  const servers = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : [];
  if (args[1] === 'list') return console.log(JSON.stringify(servers));
  if (args[1] === 'get') {
    const found = servers.find(({ name }) => name === args[2]);
    process.exitCode = found ? 0 : 1;
    return found ? console.log(JSON.stringify(found)) : console.error('No MCP server');
  }
  const rest = args.slice(args.indexOf('--') + 1);
  if (args[1] === 'add') servers.push({ name: args[2], enabled: true, transport: { type: 'stdio', command: rest[0], args: rest.slice(1) }, auth_status: 'unsupported' });
  fs.writeFileSync(file, JSON.stringify(args[1] === 'remove' ? servers.filter(({ name }) => name !== args[2]) : servers));
  return;
}
if (args[0] === 'login') return console.error('Logged in using ChatGPT');

const send = (message) => process.stdout.write(`${JSON.stringify(message)}\n`);
const waiting = new Map();
const interrupted = new Set();
let nextRequest = 1;
let threads = 0;
let turns = 0;
const ask = (method, params) =>
  new Promise((resolve) => {
    const id = nextRequest++;
    waiting.set(id, resolve);
    send({ id, method, params });
  });
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function turn(threadId, prompt) {
  const turnId = `turn-${++turns}`;
  const event = (method, params) => send({ method, params: { threadId, turnId, ...params } });
  const say = async (text) => {
    const id = `msg-${Math.random()}`;
    event('item/started', { item: { type: 'agentMessage', id, text: '' } });
    for (const word of text.split(/(?<= )/)) event('item/agentMessage/delta', { itemId: id, delta: word });
    event('item/completed', { item: { type: 'agentMessage', id, text } });
  };
  event('turn/started', { turn: { id: turnId } });

  if (/Resolva os conflitos/.test(prompt)) {
    const fs = require('node:fs');
    for (const [, name] of prompt.matchAll(/^- (.+)$/gm)) {
      const file = require('node:path').join(folder, name);
      fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace(/^(<{7}|={7}|>{7}).*\n/gm, ''));
    }
    await say('Mantive os dois lados.');
  } else if (/^Revise o trabalho/.test(prompt)) {
    await say('- **claude.txt:1**: falta uma linha final.');
  } else if (/bloco de c.digo/i.test(prompt)) {
    await say('Veja:\n\n```ts\nconst frete = calcular("SP"); // por região\n```\n');
  } else if (/arquivo/i.test(prompt)) {
    const change = { path: 'C:\\projeto\\ola.txt', kind: { type: 'add' }, diff: 'oi\n' };
    const item = { type: 'fileChange', id: `file-${turnId}`, changes: [change], status: 'inProgress' };
    event('item/started', { item });
    const { decision } = await ask('item/fileChange/requestApproval', { threadId, turnId, itemId: item.id, reason: 'Criar o arquivo pedido' });
    event('item/completed', { item: { ...item, status: decision === 'decline' ? 'declined' : 'completed' } });
    await say(decision === 'decline' ? 'Certo, não criei o arquivo.' : 'Criei o arquivo **ola.txt**.');
  } else if (/pergunt/i.test(prompt)) {
    const options = [{ label: 'Por peso', description: 'Usa o peso total' }, { label: 'Por região', description: 'Usa o CEP' }];
    const questions = [{ id: 'regra', header: 'Frete', question: 'Qual regra devo aplicar?', isOther: true, isSecret: false, options }];
    const { answers } = await ask('item/tool/requestUserInput', { threadId, turnId, itemId: 'q', questions });
    await say(`Vou calcular ${answers.regra.answers.join(', ').toLowerCase()}.`);
  } else if (/demor/i.test(prompt)) {
    event('item/started', { item: { type: 'commandExecution', id: 'slow', command: 'npm test', status: 'inProgress', aggregatedOutput: null, exitCode: null } });
    await new Promise((resolve) => (interrupted.has(turnId) ? resolve() : waiting.set(turnId, resolve)));
    event('turn/completed', { turn: { id: turnId, status: 'interrupted', error: null } });
    return;
  } else if (/queda/i.test(prompt)) {
    await pause(50);
    process.stderr.write('falha simulada');
    process.exit(3);
  } else {
    await say(`Você disse: ${prompt}`);
  }
  const tokens = (inputTokens) => ({ totalTokens: inputTokens + 200, inputTokens, cachedInputTokens: 1000, outputTokens: 200 });
  event('thread/tokenUsage/updated', { tokenUsage: { total: tokens(12000 * turns), last: tokens(12000), modelContextWindow: 100000 } });
  send({ method: 'account/rateLimits/updated', params: { rateLimits: { limitName: null, primary: { usedPercent: 37, windowDurationMins: 300, resetsAt: 1798000000 }, secondary: null } } });
  event('turn/completed', { turn: { id: turnId, status: 'completed', error: null } });
}

const methods = {
  initialize: () => ({}),
  'model/list': () => ({
    data: [{ id: 'modelo-a', displayName: 'Modelo A', description: '', hidden: false, isDefault: true, supportedReasoningEfforts: [{ reasoningEffort: 'low' }, { reasoningEffort: 'high' }] }],
  }),
  'thread/start': ({ cwd }) => ((folder = cwd), { thread: { id: `thread-${++threads}` }, model: 'modelo-a' }),
  'skills/list': () => ({ data: [{ cwd: '', errors: [], skills: [{ name: 'revisar-pr', description: 'Revisa uma PR', path: 'C:\\s\\SKILL.md', enabled: true }, { name: 'desligada', description: '', path: 'x', enabled: false }] }] }),
  'thread/compact/start': ({ threadId }) => {
    setTimeout(() => {
      const turn = { id: `turn-${++turns}`, status: 'completed', error: null };
      send({ method: 'turn/started', params: { threadId, turn } });
      send({ method: 'item/completed', params: { threadId, turnId: turn.id, item: { type: 'contextCompaction', id: `c-${turns}` } } });
      send({ method: 'turn/completed', params: { threadId, turn } });
    }, 10);
    return {};
  },
  'thread/list': () => ({
    data: ['Conversa feita no terminal', 'B', 'C', 'D', 'E', 'F', 'G'].map((name, index) => ({ id: `old-${index}`, name, preview: '', updatedAt: 1797000000 - index })),
  }),
  'thread/read': () => ({
    thread: { turns: [{ items: [{ type: 'userMessage', id: 'u1', content: [{ type: 'text', text: 'Pedido antigo' }] }, { type: 'agentMessage', id: 'a1', text: 'Resposta antiga.' }] }] },
  }),
  'thread/resume': ({ threadId }) => ({ thread: { id: threadId }, model: 'modelo-a' }),
  'thread/unsubscribe': () => ({}),
  'config/read': () => ({ config: { model: null } }),
  'turn/steer': () => {
    throw new Error('turn/steer em um turno encerrado');
  },
  'turn/start': ({ threadId, input: parts }) => {
    const pictures = parts.filter(({ type }) => type === 'localImage' && require('node:fs').existsSync(parts[0].path)).length;
    const text = parts.find(({ type }) => type === 'text')?.text ?? '';
    const skill = parts.find(({ type }) => type === 'skill');
    const input = [{ text: skill ? `skill ${skill.name}: ${text}` : pictures ? `${text} [${pictures} imagem recebida]` : text }];
    const replyTo = current;
    if (/instant/i.test(input[0].text)) {
      // The reply and the end of the turn reach the app in a single read.
      const turnId = `turn-${++turns}`;
      const item = { type: 'agentMessage', id: `msg-${turnId}`, text: 'Resposta imediata.' };
      const messages = [
        { id: current, result: { turn: { id: turnId } } },
        { method: 'item/completed', params: { threadId, turnId, item } },
        { method: 'turn/completed', params: { threadId, turn: { id: turnId, status: 'completed', error: null } } },
      ];
      process.stdout.write(messages.map((message) => `${JSON.stringify(message)}\n`).join(''));
      return undefined;
    }
    const turnId = `turn-${turns + 1}`;
    // A slow start leaves time to press stop before the app knows which turn to stop.
    setTimeout(() => {
      send({ id: replyTo, result: { turn: { id: turnId } } });
      turn(threadId, input[0].text);
    }, /demor/i.test(input[0].text) ? 1500 : 10);
    return undefined;
  },
  'turn/interrupt': ({ turnId }) => (interrupted.add(turnId), waiting.get(turnId)?.(), {}),
};

let current;
let folder;
let buffer = '';
process.stdin.on('data', (chunk) => {
  buffer += chunk;
  const lines = buffer.split('\n');
  buffer = lines.pop();
  for (const line of lines) {
    const { id, method, params, result } = JSON.parse(line);
    if (!method) waiting.get(id)?.(result);
    else if (id !== undefined) {
      current = id;
      const reply = methods[method] ? methods[method](params) : null;
      if (reply !== undefined) send(reply ? { id, result: reply } : { id, error: { message: `sem ${method}` } });
    }
  }
});
