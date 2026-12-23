// A Codex whose models each have a way of their own, since in a comparison all of them get the same request.
const args = process.argv.slice(2);
if (args.includes('--version')) return console.log('codex-cli 0.166.0');
if (args[0] === 'login') return console.error('Logged in using ChatGPT');

const send = (message) => process.stdout.write(`${JSON.stringify(message)}\n`);
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const model = (id, displayName, efforts, isDefault = false) => ({ id, displayName, description: '', hidden: false, isDefault, supportedReasoningEfforts: efforts.map((reasoningEffort) => ({ reasoningEffort })) });
const models = [model('gpt-certo', 'Certo 1', ['low', 'high'], true), model('gpt-falho', 'Falho 1', []), model('gpt-lento', 'Lento 1', [])];
const folders = new Map();
const interrupted = new Set();
let turns = 0;

async function turn(threadId, turnId, input, { model: id, effort }) {
  const event = (method, params) => send({ method, params: { threadId, turnId, ...params } });
  const prompt = input.find(({ type }) => type === 'text').text;
  const item = `msg-${turnId}`;
  const say = async (text, every = 5) => {
    for (const word of text.split(/(?<=\s)/)) {
      if (interrupted.has(turnId)) return;
      event('item/agentMessage/delta', { itemId: item, delta: word });
      if (every) await pause(every);
    }
  };
  const end = (status, message) => {
    send({ method: 'account/rateLimits/updated', params: { rateLimits: { limitName: null, primary: { usedPercent: 37, windowDurationMins: 300, resetsAt: 1798000000 }, secondary: null } } });
    event('turn/completed', { turn: { id: turnId, status, error: message ? { message } : null } });
  };
  const spend = (outputTokens) => {
    const tokens = { totalTokens: 1200 + outputTokens, inputTokens: 1200, cachedInputTokens: 200, outputTokens };
    event('thread/tokenUsage/updated', { tokenUsage: { total: tokens, last: tokens, modelContextWindow: 100000 } });
  };
  event('turn/started', { turn: { id: turnId } });
  event('item/started', { item: { type: 'agentMessage', id: item, text: '' } });
  if (/^Você é o avaliador/.test(prompt)) {
    // Finds the best by what it says, whatever its letter, as a judge that only sees the text would.
    const [, best] = /<resposta (\w) \w+>\n# Frete/.exec(prompt);
    const letters = [...prompt.matchAll(/<resposta (\w) \w+>/g)].map(([, letter]) => letter);
    // The answers may have numbered lists of their own.
    const criteria = prompt.slice(prompt.lastIndexOf('</resposta')).match(/^\d+\. /gm).length;
    const leaked = /claude|codex|gpt/i.test(prompt.replace(/<pedido[\s\S]*?<\/pedido/, ''));
    await say(`\`\`\`json\n${JSON.stringify({ notas: Object.fromEntries(letters.map((letter) => [letter, Array(criteria).fill(letter === best ? 9 : 5)])), melhor: best, motivo: leaked ? 'Vi os nomes.' : 'Explica melhor.' })}\n\`\`\``, 0);
    spend(40);
    return end('completed');
  }
  if (id === 'gpt-falho') {
    await say('Comecei a');
    return end('failed', 'Limite de uso atingido');
  }
  if (id === 'gpt-lento') {
    for (let line = 1; line < 100_000 && !interrupted.has(turnId); line += 1) {
      await say(`Linha ${line} da resposta demorada.\n\n`, 0);
      await pause(25);
    }
    return end('interrupted');
  }
  const files = require('node:fs').readdirSync(folders.get(threadId)).join(', ') || 'nenhum';
  await say(`# Frete\n\nSou o Codex, com esforço ${effort ?? 'padrão'}. Arquivos: ${files}.\n\nO frete é por peso total.\n\n\`\`\`ts\nconst frete = calcular("SP");\n\`\`\`\n\n${Array.from({ length: effort === 'low' ? 30 : 60 }, (_, index) => `${index + 1}. Passo ${index + 1}`).join('\n')}`, 0);
  spend(effort === 'low' ? 80 : 160);
  end('completed');
}

const methods = {
  initialize: () => ({}),
  'model/list': () => ({ data: models }),
  'config/read': () => ({ config: { model: null } }),
  'thread/start': ({ cwd, model: id }) => {
    const thread = { id: `thread-${folders.size + 1}` };
    folders.set(thread.id, cwd);
    return { thread, model: id ?? 'gpt-certo' };
  },
  'thread/unsubscribe': () => ({}),
  'turn/start': ({ threadId, input, ...settings }) => {
    const id = `turn-${++turns}`;
    setTimeout(() => void turn(threadId, id, input, settings), 10);
    return { turn: { id } };
  },
  'turn/interrupt': ({ turnId }) => (interrupted.add(turnId), {}),
};

let buffer = '';
process.stdin.on('data', (chunk) => {
  buffer += chunk;
  const lines = buffer.split('\n');
  buffer = lines.pop();
  for (const { id, method, params } of lines.map((line) => JSON.parse(line))) {
    if (id === undefined || !method) continue;
    send(methods[method] ? { id, result: methods[method](params) } : { id, error: { message: `sem ${method}` } });
  }
});
