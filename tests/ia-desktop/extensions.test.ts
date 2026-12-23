import { mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { splitCommand } from '@tools/ia-desktop/shared/extensions';
import { addArguments, parseClaudeServers, parseCodexServers, readInstructions, scopesToChoose, withoutSecrets, writeInstructions } from '@tools/ia-desktop/main/extensions';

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

  it('não mostra chaves nem senhas', () => {
    const hidden = (target: string) => withoutSecrets(target);
    expect(hidden('npx -y servidor --api-key abc123 --porta 80')).toBe('npx -y servidor --api-key ••• --porta 80');
    expect(hidden('node x.js --token=abc GITHUB_TOKEN=def C:\\Meus\\a.js')).toBe('node x.js --token=••• GITHUB_TOKEN=••• C:\\Meus\\a.js');
    expect(hidden('npx remoto https://a.com --header "Authorization: Bearer abc" fim')).toBe('npx remoto https://a.com --header "Authorization: Bearer ••• fim');
    expect(hidden('https://eu:senha@a.com/mcp?id=1&token=abc (HTTP)')).toBe('https://•••@a.com/mcp?id=•••&token=••• (HTTP)');
    expect(hidden('node sk-ant-123')).toBe('node •••');
    expect(hidden('npx servidor-postgres postgresql://eu:se@nha@localhost/db')).toBe('npx servidor-postgres postgresql://•••@localhost/db');
    expect(hidden('node a.js --url=https://a.com/?token=abc BANCO=postgres://eu:senha@h/db')).toBe('node a.js --url=https://a.com/?token=••• BANCO=postgres://•••@h/db');
    expect(hidden('npx r --header "Authorization: token abc" fim')).toBe('npx r --header "Authorization: token ••• fim');
    expect(hidden('npx r --header Authorization:Bearer abc fim')).toBe('npx r --header Authorization:Bearer ••• fim');
    expect(hidden('npx r --header=Authorization: Bearer abc fim')).toBe('npx r --header=Authorization: Bearer ••• fim');
    expect(hidden('node a.js "Server=x;Password=abc;Port=1"')).toBe('node a.js "Server=x;Password=•••;Port=1"');
    // Some services put the key in the address itself.
    expect(hidden('https://a.com/mcp/Zx9kQ2mV7bN4tR8wY1cD/sse')).toBe('https://a.com/mcp/•••/sse');
    // An option of one letter does not say whether it is a key.
    expect(hidden('npx -y servidor -k abc -p 8080 fim')).toBe('npx -y servidor -k ••• -p 8080 fim');
    expect(hidden('node a.js -kabc123 -k "abc" -v')).toBe('node a.js -k••• -k ••• -v');
    expect(hidden('node a.js -api-key2 abc fim')).toBe('node a.js -a••• ••• fim');
    expect(hidden('npx r -H "Authorization: Bearer abc" fim')).toBe('npx r -H "Authorization: Bearer ••• fim');
    expect(hidden('npx r -H Authorization:Bearer abc fim')).toBe('npx r -H Authorization:Bearer ••• fim');
    expect(hidden('npx r -H X-Loja: abc -H X-Loja:abc fim')).toBe('npx r -H X-Loja: ••• -H ••• fim');
    const docker = 'docker run -i --rm -v C:\\dados:/d ghcr.io/github/servidor';
    expect(hidden(docker)).toBe(docker);
    expect(hidden('python -m servidor -c ./config.json')).toBe('python -m servidor -c ./config.json');
    // What identifies the server stays.
    const plain = 'cmd /c npx -y @modelcontextprotocol/server-filesystem@2025.1.14 C:\\Meus\\projetos --porta=8080 http://auth.a.com:3000/mcp';
    expect(hidden(plain)).toBe(plain);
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

  it('não estraga um arquivo em outra codificação', () => {
    const ansi = Buffer.from('instru\xe7\xf5es', 'latin1');
    writeFileSync(join(dir, 'AGENTS.md'), ansi);
    const { text, readOnly } = readInstructions(dir).at(-1)!;
    expect(readOnly).toBe(true);
    expect(() => writeInstructions('codex', dir, text, 'novo')).toThrow('outra codificação');
    expect(readFileSync(join(dir, 'AGENTS.md')).equals(ansi)).toBe(true);
  });

  it('não segue uma pasta ou um link para fora do projeto', () => {
    const outside = mkdtempSync(join(tmpdir(), 'ia-desktop-fora-'));
    // A junction, which unlike a link to a file needs no special right on Windows.
    symlinkSync(outside, join(dir, 'AGENTS.md'), 'junction');
    // Only that one shows the problem.
    expect(readInstructions(dir).map(({ provider, scope, problem }) => [provider, scope, problem])).toEqual([
      ['claude', 'user', null],
      ['claude', 'project', null],
      ['codex', 'user', null],
      ['codex', 'project', 'AGENTS.md é um link para fora da pasta do projeto.'],
    ]);
    rmSync(outside, { recursive: true, force: true });
    expect(() => writeInstructions('codex', dir, null, 'novo')).toThrow('link para fora');
  });

  it('diz qual dos arquivos do Codex tem o problema', () => {
    writeFileSync(join(dir, 'AGENTS.md'), 'comum');
    const outside = mkdtempSync(join(tmpdir(), 'ia-desktop-fora-'));
    symlinkSync(outside, join(dir, 'AGENTS.override.md'), 'junction');
    expect(readInstructions(dir).at(-1)).toMatchObject({ path: join(dir, 'AGENTS.override.md'), problem: 'AGENTS.override.md é um link para fora da pasta do projeto.' });
    rmSync(outside, { recursive: true, force: true });
  });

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
