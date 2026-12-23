// A stand-in for the Codex CLI. What it answers comes from files, so a test can change it while the tool is open.
const fs = require('node:fs');
const { join } = require('node:path');
const args = process.argv.slice(2);
if (args.includes('--version')) return console.log('codex-cli 0.166.0');
if (args[0] === 'login') return console.error('Logged in using ChatGPT');

const home = process.env.USERPROFILE;
const send = (message) => process.stdout.write(`${JSON.stringify(message)}\n`);
let count = 0;

/** Each question takes the first answer that is still there. Without one, it waits to be stopped. */
function nextAnswer(prompt) {
  count += 1;
  fs.writeFileSync(join(home, `pedido-${count}.txt`), prompt);
  const file = join(home, 'respostas.json');
  const answers = JSON.parse(fs.readFileSync(file, 'utf8'));
  const answer = answers.shift();
  fs.writeFileSync(file, JSON.stringify(answers));
  return answer;
}

const methods = {
  initialize: () => ({}),
  'model/list': () => ({ data: [{ id: 'modelo-a', displayName: 'Modelo A', description: '', hidden: false, isDefault: true, supportedReasoningEfforts: [{ reasoningEffort: 'low' }, { reasoningEffort: 'high' }] }] }),
  'config/read': () => ({ config: { model: null } }),
  'thread/start': () => ({ thread: { id: `thread-${count}` }, model: 'modelo-a' }),
  'thread/unsubscribe': () => ({}),
  'turn/interrupt': ({ threadId, turnId }) => (send({ method: 'turn/completed', params: { threadId, turn: { id: turnId, status: 'interrupted', error: null } } }), {}),
  'turn/start': ({ threadId, input, sandboxPolicy }) => {
    const answer = nextAnswer(`${sandboxPolicy.type}\n${input.map(({ text }) => text).join('\n')}`);
    const turn = { id: `turn-${count}`, status: 'completed', error: null };
    if (answer !== undefined) {
      setTimeout(() => {
        send({ method: 'item/completed', params: { threadId, turnId: turn.id, item: { type: 'agentMessage', id: `msg-${count}`, text: typeof answer === 'string' ? answer : JSON.stringify(answer) } } });
        send({ method: 'turn/completed', params: { threadId, turn } });
      }, 50);
    }
    return { turn: { id: turn.id } };
  },
};

let buffer = '';
process.stdin.on('data', (chunk) => {
  buffer += chunk;
  const lines = buffer.split('\n');
  buffer = lines.pop();
  for (const { id, method, params } of lines.filter(Boolean).map((line) => JSON.parse(line))) {
    if (id === undefined || !method) continue;
    send(methods[method] ? { id, result: methods[method](params) } : { id, error: { message: `sem ${method}` } });
  }
});
