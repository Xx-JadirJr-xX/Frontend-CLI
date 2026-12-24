// A stand-in for the Claude CLI: the part of its stream protocol the Agent SDK uses.
const args = process.argv.slice(2);
if (args.includes('--version')) return console.log('2.1.317 (Claude Code)');
if (args[0] === 'auth') return console.log(JSON.stringify({ loggedIn: true, authMethod: 'claude.ai' }));

const fs = require('node:fs');
const path = require('node:path');
if (args[0] === 'mcp') {
  const file = path.join(process.env.USERPROFILE, 'claude-mcp.json');
  const servers = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
  const name = args[1] === 'add' ? args[args.indexOf('--') - 1] : args[2];
  if (args[1] === 'add') servers[name] = args.slice(args.indexOf('--') + 1);
  else if (!servers[name]) return (process.exitCode = 1);
  if (args[1] === 'get') return console.log(`${name}:\n  Command: ${servers[name][0]}\n  Args: ${servers[name].slice(1).join(' ')}`);
  if (args[1] === 'remove') delete servers[name];
  return fs.writeFileSync(file, JSON.stringify(servers));
}
const session_id = require('node:crypto').randomUUID();
const send = (message) => process.stdout.write(`${JSON.stringify(message)}\n`);
const waiting = new Map();
let count = 0;
const model = { value: 'modelo-c', displayName: 'Modelo C', description: '' };
const base = { session_id, parent_tool_use_id: null };

function askPermission(tool_name, input) {
  const request_id = `ask-${++count}`;
  send({ type: 'control_request', request_id, request: { subtype: 'can_use_tool', tool_name, input, tool_use_id: `tool-${count}` } });
  return new Promise((resolve) => waiting.set(request_id, resolve));
}

async function turn(text) {
  send({ ...base, type: 'system', subtype: 'init', uuid: 'i', cwd: process.cwd(), tools: [], mcp_servers: [], model: 'modelo-c', permissionMode: 'default', slash_commands: [], apiKeySource: 'none' });
  let answer = `Claude ouviu: ${text.slice(0, 60)}`;
  if (/escreva/i.test(text)) {
    const input = { file_path: path.join(process.cwd(), 'claude.txt'), content: 'feito pelo Claude\n' };
    const { behavior } = await askPermission('Write', input);
    if (behavior === 'allow') fs.writeFileSync(input.file_path, input.content);
    answer = behavior === 'allow' ? 'Escrevi claude.txt.' : 'Não escrevi.';
  }
  const id = `msg-${++count}`;
  send({ ...base, type: 'assistant', uuid: id, message: { id, role: 'assistant', content: [{ type: 'text', text: answer }], usage: { input_tokens: 100, output_tokens: 10 } } });
  send({
    ...base, type: 'result', subtype: 'success', uuid: `r-${id}`, is_error: false, result: answer, duration_ms: 1, duration_api_ms: 1, num_turns: 1, stop_reason: null,
    total_cost_usd: 0.002, usage: {}, permission_denials: [],
    modelUsage: { 'modelo-c': { inputTokens: 100, outputTokens: 10, cacheReadInputTokens: 0, cacheCreationInputTokens: 0, webSearchRequests: 0, costUSD: 0.002, contextWindow: 200000, maxOutputTokens: 1 } },
  });
}

let buffer = '';
process.stdin.on('data', (chunk) => {
  buffer += chunk;
  const lines = buffer.split('\n');
  buffer = lines.pop();
  for (const line of lines.filter(Boolean)) {
    const message = JSON.parse(line);
    if (message.type === 'control_request') {
      const response = message.request.subtype === 'initialize' ? { commands: [], agents: [], models: [model], account: {}, output_style: 'default', available_output_styles: [] } : {};
      send({ type: 'control_response', response: { subtype: 'success', request_id: message.request_id, response } });
    } else if (message.type === 'control_response') waiting.get(message.response.request_id)?.(message.response.response);
    else if (message.type === 'user') void turn(typeof message.message.content === 'string' ? message.message.content : message.message.content.map((part) => part.text).join(''));
  }
});
process.stdin.on('end', () => process.exit(0));
