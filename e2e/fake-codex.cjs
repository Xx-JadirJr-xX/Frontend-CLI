// A stand-in for the Codex CLI that follows a script, chosen by words in the prompt.
const args = process.argv.slice(2);
if (args.includes('--version')) return console.log('codex-cli 0.166.0');
if (args[0] === 'login') return console.error('Logged in using ChatGPT');

const send = (message) => process.stdout.write(`${JSON.stringify(message)}\n`);
const waiting = new Map();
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

  if (/arquivo/i.test(prompt)) {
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
    await new Promise((resolve) => waiting.set(turnId, resolve));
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
  'thread/start': () => ({ thread: { id: `thread-${++threads}` }, model: 'modelo-a' }),
  'thread/unsubscribe': () => ({}),
  'turn/start': ({ threadId, input }) => {
    setTimeout(() => turn(threadId, input[0].text), 10);
    return { turn: { id: `turn-${turns + 1}` } };
  },
  'turn/interrupt': ({ turnId }) => (waiting.get(turnId)?.(), {}),
};

let buffer = '';
process.stdin.on('data', (chunk) => {
  buffer += chunk;
  const lines = buffer.split('\n');
  buffer = lines.pop();
  for (const line of lines) {
    const { id, method, params, result } = JSON.parse(line);
    if (!method) waiting.get(id)?.(result);
    else if (id !== undefined) send(methods[method] ? { id, result: methods[method](params) } : { id, error: { message: `sem ${method}` } });
  }
});
