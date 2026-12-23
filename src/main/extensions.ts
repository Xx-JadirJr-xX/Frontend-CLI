import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { SERVER_NAME, splitCommand, type Instructions, type McpScope, type McpServer, type NewMcpServer } from '@shared/extensions';
import { PROVIDER_IDS, PROVIDERS, type ProviderId } from '@shared/provider';
import { locateCli } from './cli/locate';
import { runCli } from './cli/run';
import { isWebUrl } from './validation';

/** Claude starts each server to see whether it answers. */
const LIST_TIMEOUT = 90_000;

/** The CLIs keep these settings, so they are the ones to read and change them. */
async function mcp(provider: ProviderId, cwd: string, args: string[]): Promise<string> {
  const launch = locateCli(provider);
  if (!launch) throw new Error(`O CLI do ${PROVIDERS[provider].name} não foi encontrado.`);
  const { code, stdout, stderr } = await runCli(launch, ['mcp', ...args], LIST_TIMEOUT, cwd);
  if (code !== 0) throw new Error(stderr.trim() || stdout.trim() || `O comando falhou (código ${code}).`);
  return stdout;
}

/** Reads `claude mcp list`, which is meant for people: `name: target - ✓ Connected`. */
export function parseClaudeServers(output: string): McpServer[] {
  return output.split(/\r?\n/).flatMap((line): McpServer[] => {
    const [, name, target, mark, detail] = /^(\S.*?): (.+) - ([^\w\s]) (.+)$/u.exec(line) ?? [];
    if (!name || !target || !mark || !detail) return [];
    const state = /auth/i.test(detail) ? 'needs-login' : /^[✓✔]$/u.test(mark) ? 'ok' : /^[✗✘×]$/u.test(mark) ? 'failed' : 'unknown';
    return [{ name, target, state, detail }];
  });
}

interface CodexServer {
  name: string;
  enabled: boolean;
  disabled_reason?: string | null;
  transport: { type: string; command?: string; args?: string[]; url?: string };
  auth_status?: string;
}

/** Reads `codex mcp list --json`. Arguments may hold secrets, but they are the user's own and shown only here. */
export function parseCodexServers(output: string): McpServer[] {
  return (JSON.parse(output) as CodexServer[]).map(({ name, enabled, disabled_reason, transport, auth_status }) => ({
    name,
    target: transport.url ?? [transport.command, ...(transport.args ?? [])].join(' '),
    state: !enabled ? 'disabled' : auth_status === 'not_logged_in' ? 'needs-login' : 'unknown',
    detail: !enabled ? disabled_reason || 'Desativado' : auth_status === 'not_logged_in' ? 'Precisa de login' : 'Configurado',
  }));
}

export async function listServers(provider: ProviderId, cwd: string): Promise<McpServer[]> {
  return provider === 'claude' ? parseClaudeServers(await mcp('claude', cwd, ['list'])) : parseCodexServers(await mcp('codex', cwd, ['list', '--json']));
}

/** The arguments that add a server. Everything the user typed comes after `--`, so none of it is read as an option. */
export function addArguments(provider: ProviderId, { name, target, scope }: NewMcpServer, platform = process.platform): string[] {
  if (!SERVER_NAME.test(name)) throw new Error('O nome só pode ter letras, números, hífen e sublinhado.');
  if (isWebUrl(target.trim())) {
    return provider === 'claude' ? ['add', '--transport', 'http', '--scope', scope, name, target.trim()] : ['add', name, '--url', target.trim()];
  }
  const command = splitCommand(target);
  if (!command.length) throw new Error('Informe um comando ou um endereço.');
  if (provider === 'codex') return ['add', name, '--', ...command];
  // What npm installs on Windows are `.cmd` files, which Claude only runs through cmd.
  const wrapped = platform === 'win32' && /^(?:npx|npm|pnpm|yarn|bunx)$/i.test(command[0]!) ? ['cmd', '/c', ...command] : command;
  return ['add', '--scope', scope, name, '--', ...wrapped];
}

export async function addServer(provider: ProviderId, cwd: string, server: NewMcpServer): Promise<void> {
  await mcp(provider, cwd, addArguments(provider, server));
}

/** Reads the places from what Claude answers when a name is in more than one: `claude mcp remove x -s user`. */
export const scopesToChoose = (message: string) => (message.includes('multiple scopes') ? [...message.matchAll(/ -s (local|project|user)\b/g)].map(([, scope]) => scope as McpScope) : []);

/** Resolves to the places to choose from when the server is in more than one. Then nothing was removed. */
export async function removeServer(provider: ProviderId, cwd: string, name: string, scope: McpScope | null): Promise<McpScope[]> {
  if (name.startsWith('-')) throw new Error('Nome inválido.');
  try {
    await mcp(provider, cwd, ['remove', ...(scope && provider === 'claude' ? ['--scope', scope] : []), name]);
    return [];
  } catch (error) {
    const scopes = error instanceof Error ? scopesToChoose(error.message) : [];
    if (scopes.length) return scopes;
    throw error;
  }
}

/** The first that has something in it is the one the agent reads. */
const FILES: Record<ProviderId, { names: [string, ...string[]]; home: () => string }> = {
  claude: { names: ['CLAUDE.md'], home: () => process.env.CLAUDE_CONFIG_DIR || join(homedir(), '.claude') },
  codex: { names: ['AGENTS.override.md', 'AGENTS.md'], home: () => process.env.CODEX_HOME || join(homedir(), '.codex') },
};

function readText(path: string): string | null {
  try {
    return readFileSync(path, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error;
  }
}

function instructionsPath(provider: ProviderId, cwd: string | null): string {
  const { names, home } = FILES[provider];
  const paths = names.map((name) => join(cwd ?? home(), name));
  return paths.find((path) => readText(path)?.trim()) ?? paths.at(-1)!;
}

export function readInstructions(cwd: string | null): Instructions[] {
  return PROVIDER_IDS.flatMap((provider) =>
    (cwd ? (['user', 'project'] as const) : (['user'] as const)).map((scope) => {
      const path = instructionsPath(provider, scope === 'user' ? null : cwd);
      return { provider, scope, path, text: readText(path) };
    }),
  );
}

/**
 * `original` is what the user started from. If the file is no longer that, nothing is written.
 * Compares and writes in one go, so of two saves at the same time only the first one counts.
 */
export function writeInstructions(provider: ProviderId, cwd: string | null, original: string | null, text: string): void {
  const path = instructionsPath(provider, cwd);
  if (readText(path) !== original) throw new Error(`${basename(path)} mudou no disco desde que foi aberto. Copie o seu texto e abra a tela de novo.`);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
}
