import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ClaudeProvider } from '@platform/main/providers/claude';
import { CodexProvider } from '@platform/main/providers/codex';

const calls = vi.hoisted(() => ({ codex: [] as { method: string; params: Record<string, unknown> }[], claude: [] as Record<string, unknown>[] }));
vi.mock('@platform/main/cli/locate', async (original) => ({ ...(await original<object>()), locateCli: () => ({ command: 'cli', prefixArgs: [] }) }));
vi.mock('@platform/main/providers/codex/rpc', async (original) => ({
  ...(await original<object>()),
  CodexRpc: class {
    async request(method: string, params: Record<string, unknown>) {
      calls.codex.push({ method, params });
      if (method === 'config/read') return { config: { model: 'm', mcp_servers: { banco: {}, node_repl: {} } } };
      return { thread: { id: 't' }, model: 'm' };
    }
    notify() {}
    stop() {}
  },
}));
vi.mock('@anthropic-ai/claude-agent-sdk', () => ({
  query: ({ options }: { options: Record<string, unknown> }) => {
    calls.claude.push(options);
    return { async *[Symbol.asyncIterator]() {}, close() {} };
  },
}));

const start = { cwd: 'C:\\vazia', settings: { model: null, effort: null, permission: 'plan' as const }, emit: () => {} };
beforeEach(() => {
  calls.codex.length = 0;
  calls.claude.length = 0;
});

describe('uma conversa sem ferramentas', () => {
  it('no Codex não alcança o computador nem os servidores do usuário', async () => {
    await new CodexProvider('0', () => {}).start({ ...start, tools: false });
    const { params } = calls.codex.find(({ method }) => method === 'thread/start')!;
    expect(params.environments).toEqual([]);
    expect(params.config).toMatchObject({ web_search: 'disabled', 'features.shell_tool': false, 'features.plugins': false, 'mcp_servers.banco.enabled': false, 'mcp_servers.node_repl.enabled': false });
  });

  it('no Claude não recebe nenhuma', async () => {
    await new ClaudeProvider(() => {}).start({ ...start, tools: false });
    expect(calls.claude[0]).toMatchObject({ tools: [], mcpServers: {}, strictMcpConfig: true });
  });

  it('só tem os servidores do próprio aplicativo, quando ele dá algum', async () => {
    const servers = { banco: { command: 'cmd', args: ['/c', 'link.cmd'] } };
    await new CodexProvider('0', () => {}).start({ ...start, tools: false, servers });
    await new ClaudeProvider(() => {}).start({ ...start, tools: false, servers });
    const { params } = calls.codex.find(({ method }) => method === 'thread/start')!;
    expect(params.config).toMatchObject({ 'mcp_servers.banco.enabled': true, 'mcp_servers.banco.command': 'cmd', 'mcp_servers.banco.args': ['/c', 'link.cmd'], 'mcp_servers.node_repl.enabled': false, 'features.shell_tool': false });
    expect(calls.claude[0]).toMatchObject({ tools: [], mcpServers: servers, strictMcpConfig: true, allowedTools: ['mcp__banco'] });
  });

  it('sem pedir isso, nada muda', async () => {
    await new CodexProvider('0', () => {}).start(start);
    await new ClaudeProvider(() => {}).start(start);
    const { params } = calls.codex.find(({ method }) => method === 'thread/start')!;
    expect(Object.keys(params).sort()).toEqual(['approvalPolicy', 'cwd', 'sandbox']);
    expect(calls.claude[0]).not.toHaveProperty('tools');
    expect(calls.claude[0]).not.toHaveProperty('strictMcpConfig');
  });
});
