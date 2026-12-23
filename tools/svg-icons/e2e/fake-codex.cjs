// A stand-in for the Codex CLI that draws. What it draws depends on words in the request.
const args = process.argv.slice(2);
if (args.includes('--version')) return console.log('codex-cli 0.166.0');
if (args[0] === 'login') return console.error('Logged in using ChatGPT');
const fs = require('node:fs');
const send = (message) => process.stdout.write(`${JSON.stringify(message)}\n`);
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const stops = new Map();
let turns = 0;
let thread;

const drawing = (title, inside) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">\n<title>${title}</title>\n${inside}\n</svg>`;

async function turn(threadId, turnId, input) {
  const event = (method, params) => send({ method, params: { threadId, turnId, ...params } });
  const prompt = input.find(({ type }) => type === 'text').text;
  // For the test to see what was asked.
  fs.appendFileSync(require('node:path').join(process.env.USERPROFILE, 'prompts.jsonl'), `${JSON.stringify({ prompt, images: input.filter(({ type }) => type === 'localImage').length, environments: thread.environments })}\n`);
  let stopped = false;
  const stop = new Promise((resolve) => stops.set(turnId, () => ((stopped = true), resolve())));
  event('turn/started', { turn: { id: turnId } });
  const say = async (pieces) => {
    const id = `msg-${turnId}`;
    event('item/started', { item: { type: 'agentMessage', id, text: '' } });
    for (const piece of pieces) {
      if (typeof piece === 'number') await Promise.race([pause(piece), stop]);
      else if (!stopped) event('item/agentMessage/delta', { itemId: id, delta: piece });
    }
    if (!stopped) event('item/completed', { item: { type: 'agentMessage', id, text: pieces.filter((piece) => typeof piece === 'string').join('') } });
  };
  if (/O que mudar: .*demore/.test(prompt) || /SVG: .*demore/.test(prompt)) await say([30_000]);
  else if (/O que mudar/.test(prompt)) await say(['Pronto:\n', prompt.match(/<svg[\s\S]*<\/svg>/)[0].replace('stroke-width="2"', 'stroke-width="1"').replace('<path', '<circle cx="12" cy="12" r="3"/><path')]);
  else if (/SVG: .*nada/.test(prompt)) await say(['Não consigo desenhar isso.']);
  else {
    await say([
      drawing('Casa simples', '<script>globalThis.hacked = true; fetch("https://example.com/roubo")</script><path d="M3 11 12 3l9 8v10H3z" onclick="alert(1)"/>').slice(0, 120),
      drawing('Casa simples', '<script>globalThis.hacked = true; fetch("https://example.com/roubo")</script><path d="M3 11 12 3l9 8v10H3z" onclick="alert(1)"/>').slice(120),
      1500,
      `\n\n${drawing('Casa com porta', '<path d="M3 11 12 3l9 8v10H3z"/><path d="M10 21v-6h4v6"/>')}`,
    ]);
  }
  event('turn/completed', { turn: { id: turnId, status: stopped ? 'interrupted' : 'completed', error: null } });
}

const methods = {
  initialize: () => ({}),
  'model/list': () => ({ data: [{ id: 'modelo-a', displayName: 'Modelo A', description: '', hidden: false, isDefault: true, supportedReasoningEfforts: [{ reasoningEffort: 'low' }, { reasoningEffort: 'high' }] }] }),
  'thread/start': (params) => ((thread = params), { thread: { id: `thread-${turns}` }, model: 'modelo-a' }),
  'thread/unsubscribe': () => ({}),
  'config/read': () => ({ config: { model: null } }),
  'turn/start': ({ threadId, input }) => {
    const id = `turn-${(turns += 1)}`;
    setTimeout(() => turn(threadId, id, input), 10);
    return { turn: { id } };
  },
  'turn/interrupt': ({ turnId }) => (stops.get(turnId)?.(), {}),
};

let buffer = '';
process.stdin.on('data', (chunk) => {
  buffer += chunk;
  const lines = buffer.split('\n');
  buffer = lines.pop();
  for (const line of lines) {
    const { id, method, params } = JSON.parse(line);
    if (id === undefined) continue;
    send(methods[method] ? { id, result: methods[method](params) } : { id, error: { message: `sem ${method}` } });
  }
});
