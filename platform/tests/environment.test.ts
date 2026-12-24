import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { childEnv } from '@platform/main/cli/env';
import { locateCli } from '@platform/main/cli/locate';
import { runCli } from '@platform/main/cli/run';
import {
  checkEnvironment,
  environmentWarnings,
  parseClaudeAuth,
  parseCodexAuth,
  parseVersion,
} from '@platform/main/providers/environment';

let root: string;
beforeEach(() => (root = mkdtempSync(join(tmpdir(), 'ia-desktop-'))));
afterEach(() => rmSync(root, { recursive: true, force: true }));

function touch(...parts: string[]): string {
  const file = join(root, ...parts);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, '');
  return file;
}

const locate = (id: 'claude' | 'codex', dirs: string[]) =>
  locateCli(id, { env: { Path: dirs.map((dir) => join(root, dir)).join(';') }, home: join(root, 'home'), platform: 'win32' });

describe('locateCli no Windows', () => {
  it('devolve null quando o CLI não existe', () => {
    expect(locate('claude', ['bin'])).toBeNull();
  });

  it('usa o executável nativo', () => {
    const exe = touch('bin', 'claude.exe');
    expect(locate('claude', ['bin'])).toEqual({ command: exe, prefixArgs: [], path: exe });
  });

  it('procura em ~/.local/bin mesmo fora do PATH', () => {
    const exe = touch('home', '.local', 'bin', 'claude.exe');
    expect(locate('claude', [])?.path).toBe(exe);
  });

  it('resolve o .cmd do npm para o script, sem passar pelo shell', () => {
    const shim = touch('npm', 'codex.cmd');
    const entry = touch('npm', 'node_modules', '@openai', 'codex', 'bin', 'codex.js');
    const node = touch('nodejs', 'node.exe');
    expect(locate('codex', ['npm', 'nodejs'])).toEqual({ command: node, prefixArgs: [entry], path: shim });
  });

  it('ignora um .cmd cujo pacote não foi encontrado', () => {
    touch('npm', 'codex.cmd');
    expect(locate('codex', ['npm'])).toBeNull();
  });
});

describe('leitura do status de login', () => {
  const result = (code: number, stdout: string, stderr = '') => ({ code, stdout, stderr });

  it('entende o JSON do Claude', () => {
    expect(parseClaudeAuth(result(0, '{"loggedIn":true,"authMethod":"claude.ai"}'))).toEqual({
      auth: 'signed-in',
      authMethod: 'claude.ai',
    });
    expect(parseClaudeAuth(result(1, '{"loggedIn":false,"authMethod":"none"}')).auth).toBe('signed-out');
    expect(parseClaudeAuth(result(1, 'erro')).auth).toBe('unknown');
  });

  it('entende a frase do Codex e descarta a chave mascarada', () => {
    expect(parseCodexAuth(result(0, '', 'Logged in using ChatGPT\n')).authMethod).toBe('ChatGPT');
    expect(parseCodexAuth(result(0, 'Logged in using an API key - sk-***abc')).authMethod).toBe('API key');
    expect(parseCodexAuth(result(1, '', 'Not logged in')).auth).toBe('signed-out');
    expect(parseCodexAuth(result(1, 'panic')).auth).toBe('unknown');
  });

  it('extrai a versão', () => {
    expect(parseVersion('2.1.317 (Claude Code)')).toBe('2.1.317');
    expect(parseVersion('codex-cli 0.166.0')).toBe('0.166.0');
    expect(parseVersion('?')).toBeNull();
  });
});

describe('execução do CLI', () => {
  const script = (code: string) => {
    const file = touch('cli.cjs');
    writeFileSync(file, code);
    return { command: process.execPath, prefixArgs: [file], path: file };
  };

  it('distingue um CLI que falhou de uma conta sem login', async () => {
    const broken = await checkEnvironment('codex', script('console.error("panic"); process.exit(2)'));
    expect(broken).toMatchObject({ auth: 'unknown', error: expect.stringContaining('não informou') });
    const signedOut = await checkEnvironment('codex', script('console.error("Not logged in"); process.exit(1)'));
    expect(signedOut).toMatchObject({ auth: 'signed-out', error: null });
  });

  it('encerra também os processos filhos quando o tempo acaba', async () => {
    const pidFile = join(root, 'pid');
    const launch = script(`
      const child = require('child_process').spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'inherit' });
      require('fs').writeFileSync(${JSON.stringify(pidFile)}, String(child.pid));
      setInterval(() => {}, 1000);`);
    await expect(runCli(launch, [], 1500)).rejects.toThrow('não respondeu');
    const pid = Number(readFileSync(pidFile, 'utf8'));
    await expect.poll(() => isAlive(pid), { timeout: 5000 }).toBe(false);
  });

  it.runIf(process.platform !== 'win32')('encerra o que ficou depois que o CLI saiu', async () => {
    const pidFile = join(root, 'pid-do-que-ficou');
    const launch = script(`
      const child = require('child_process').spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'inherit' });
      require('fs').writeFileSync(${JSON.stringify(pidFile)}, String(child.pid));
      child.unref();`);
    await expect(runCli(launch, [], 1500)).rejects.toThrow('não respondeu');
    await expect.poll(() => isAlive(Number(readFileSync(pidFile, 'utf8'))), { timeout: 5000 }).toBe(false);
  });
});

function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

describe('ambiente', () => {
  it('remove marcadores de sessão e mantém a configuração do usuário', () => {
    expect(childEnv({ CLAUDECODE: '1', CLAUDE_CODE_USE_BEDROCK: '1', PATH: 'x', VAZIA: undefined })).toEqual({
      CLAUDE_CODE_USE_BEDROCK: '1',
      PATH: 'x',
    });
  });

  it('avisa sobre API key e versão não homologada', () => {
    expect(environmentWarnings('claude', '2.1.317', {})).toEqual([]);
    expect(environmentWarnings('claude', '9.0.0', { ANTHROPIC_API_KEY: 'x' })).toHaveLength(2);
  });

  it('relata quando o CLI não pode ser iniciado', async () => {
    const missing = join(root, 'nada.exe');
    const status = await checkEnvironment('claude', { command: missing, prefixArgs: [], path: missing });
    expect(status.error).toContain('ENOENT');
    expect(status.auth).toBe('unknown');
  });
});
