import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { splitCommand } from '@shared/extensions';
import { addArguments, parseClaudeServers, parseCodexServers, readInstructions, scopesToChoose, writeInstructions } from '../src/main/extensions';

describe('servidores MCP', () => {
  it('lê a lista de cada CLI', () => {
    const output = 'Checking MCP server health...\n\ngithub: https://api.x.com/mcp (HTTP) - ✓ Connected\nplugin:a:b: npx -y pacote - ✗ Failed to connect\nnotas: https://n.com - ! Needs authentication\n';
    expect(parseClaudeServers(output).map(({ name, state, target }) => [name, state, target])).toEqual([
      ['github', 'ok', 'https://api.x.com/mcp (HTTP)'],
      ['plugin:a:b', 'failed', 'npx -y pacote'],
      ['notas', 'needs-login', 'https://n.com'],
    ]);
    expect(parseClaudeServers('No MCP servers configured. Use `claude mcp add` to add a server.')).toEqual([]);
    const servers = [
      { name: 'a', enabled: true, transport: { type: 'stdio', command: 'node', args: ['x.js'] }, auth_status: 'unsupported' },
      { name: 'b', enabled: false, disabled_reason: null, transport: { type: 'streamable_http', url: 'https://b' } },
    ];
    expect(parseCodexServers(JSON.stringify(servers))).toMatchObject([{ target: 'node x.js', state: 'unknown' }, { target: 'https://b', state: 'disabled' }]);
  });

  it('separa o comando como foi digitado', () => {
    expect(splitCommand('npx -y pacote "C:\\Meus Documentos\\a" --modo=\'dois nomes\' ""')).toEqual(['npx', '-y', 'pacote', 'C:\\Meus Documentos\\a', '--modo=dois nomes', '']);
    expect(splitCommand('   ')).toEqual([]);
  });

  it('monta o comando de cada CLI sem deixar o texto virar opção', () => {
    const command = { name: 'a', target: 'npx -y x --scope user', scope: 'user' as const };
    expect(addArguments('codex', command)).toEqual(['add', 'a', '--', 'npx', '-y', 'x', '--scope', 'user']);
    expect(addArguments('claude', command, 'win32')).toEqual(['add', '--scope', 'user', 'a', '--', 'cmd', '/c', 'npx', '-y', 'x', '--scope', 'user']);
    expect(addArguments('claude', { ...command, target: 'https://x.com/mcp', scope: 'project' })).toEqual(['add', '--transport', 'http', '--scope', 'project', 'a', 'https://x.com/mcp']);
    expect(addArguments('codex', { ...command, target: 'https://x.com/mcp' })).toEqual(['add', 'a', '--url', 'https://x.com/mcp']);
    expect(() => addArguments('codex', { ...command, name: '--url' })).toThrow('só pode ter letras');
  });
});

it('lê os lugares onde um servidor está', () => {
  const answer = 'MCP server "x" exists in multiple scopes:\n  - Project config\n\nTo remove from a specific scope, use:\n  claude mcp remove x -s project\n  claude mcp remove x -s user\n';
  expect(scopesToChoose(answer)).toEqual(['project', 'user']);
  expect(scopesToChoose('No MCP server found with name: x')).toEqual([]);
});

describe('instruções', () => {
  let dir: string;
  beforeEach(() => (dir = mkdtempSync(join(tmpdir(), 'ia-desktop-ins-'))));
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('abre o arquivo que o Codex de fato lê', () => {
    writeFileSync(join(dir, 'AGENTS.md'), 'comum');
    writeFileSync(join(dir, 'AGENTS.override.md'), 'por cima');
    expect(readInstructions(dir).at(-1)).toMatchObject({ path: join(dir, 'AGENTS.override.md'), text: 'por cima' });
    writeInstructions('codex', dir, 'por cima', 'novo');
    expect(readFileSync(join(dir, 'AGENTS.md'), 'utf8')).toBe('comum');
  });

  it('cria, atualiza e não passa por cima do que mudou', () => {
    const mine = () => readInstructions(dir).find(({ provider, scope }) => provider === 'codex' && scope === 'project')!;
    expect(mine()).toMatchObject({ path: join(dir, 'AGENTS.md'), text: null });
    writeInstructions('codex', dir, null, 'um');
    expect(mine().text).toBe('um');
    writeFileSync(join(dir, 'AGENTS.md'), 'de fora');
    expect(() => writeInstructions('codex', dir, 'um', 'dois')).toThrow('mudou no disco');
    expect(() => writeInstructions('codex', dir, null, 'dois')).toThrow('mudou no disco');
    expect(readFileSync(join(dir, 'AGENTS.md'), 'utf8')).toBe('de fora');
  });
});
