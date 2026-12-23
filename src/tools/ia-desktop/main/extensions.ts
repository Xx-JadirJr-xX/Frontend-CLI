import { lstatSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, isAbsolute, join, relative, sep } from 'node:path';
import { SERVER_NAME, splitCommand, type Instructions, type McpScope, type McpServer, type NewMcpServer } from '@tools/ia-desktop/shared/extensions';
import { PROVIDER_IDS, PROVIDERS, type ProviderId } from '@platform/shared/provider';
import { locateCli } from '@platform/main/cli/locate';
import { runCli } from '@platform/main/cli/run';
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

const SECRET = /key|token|secret|passw|pwd|auth|credential|bearer|\bpat\b/i;
/** Comes before the key in a header, which then has one more word to go. */
const SCHEME = /^["']?(?:bearer|basic|token|digest|api-?key)$/i;
const NAMED = /^(["']?[-/]*[\w.-]+[=:])(.*)$/;
/** `;Password=x` in a connection string, or `"token":"x"` in JSON. */
const PAIR = new RegExp(`([;,{]["']?[\\w.-]*(?:${SECRET.source})[\\w.-]*["']?[=:]["']?)[^;,}"']+`, 'gi');
/** `-k abc` does not say what it is, so what follows is hidden too. */
const UNNAMED = /^-[a-z]$/i;
/** The ones of npx, python and docker that come right before what identifies the server. */
const NO_VALUE = new Set(['-y', '-m', '-i']);
/** Ports, folders, addresses and packages with an owner say something and give nothing away. */
const HARMLESS = /^(?:\d{1,5}|[a-z]:[\\/].*|\.{0,2}[\\/].*|[a-z][\w+.-]*:\/\/.*|@[\w.-]+\/[\w.@/-]+)$/i;
const KNOWN_KEY = /^(?:sk[-_]|gh[opsu]_|github_pat_|xox[a-z]-|glpat-|figd_|ntn_|hf_|AKIA|AIza)/;
/** Long and with a bit of everything, or a long number in hexadecimal: nobody names things like that. */
const RANDOM = /^(?:(?=.*[a-z])(?=.*[A-Z])(?=.*\d)[\w+=~-]{20,}|[\da-f-]{32,})$/;

const isKey = (word: string) => KNOWN_KEY.test(word) || RANDOM.test(word);

function hideInUrl(url: string): string {
  return url
    .replace(/\/\/[^/\s]+@/, '//•••@')
    .replace(/([?&#][^=&]+=)[^&\s"']+/g, '$1•••')
    .replace(/(?<=[/?&#])[^/?&#"']+/g, (word) => (isKey(word) ? '•••' : word));
}

/** Hides what may be a key or a password in a command or an address. The rest says which server it is. */
export function withoutSecrets(target: string): string {
  /** The next word is the value of something secret. */
  let next = false;
  /** It follows an option of one letter. */
  let unnamed = false;
  const hide = (part: string): string => {
    if (/^["']?[a-z][\w+.-]*:\/\//i.test(part)) return hideInUrl(part);
    const [, name, value = ''] = NAMED.exec(part) ?? [];
    if (!name) {
      // An option such as `--api-key`, followed by its value.
      next = /^--?[\w-]+$/.test(part) && SECRET.test(part);
      return isKey(part.replace(/["']/g, '')) ? '•••' : part;
    }
    if (!SECRET.test(name)) return name + hide(value);
    next = value === '' || SCHEME.test(value);
    return next ? part : `${name}•••`;
  };
  return target
    .split(/(\s+)/)
    .map((part) => {
      if (!part.trim()) return part;
      if (!next) {
        const value = unnamed && !part.startsWith('-') && !HARMLESS.test(part.replace(/["']/g, ''));
        unnamed = UNNAMED.test(part) && !NO_VALUE.has(part);
        if (value) {
          // `-H "Authorization: Bearer x"`: the name of a header says what it is, and the key is still to come.
          const shown = hide(part);
          next ||= part.endsWith(':');
          return next ? shown : '•••';
        }
        // `-kabc123`, all in one word. It may also be the name of an option, such as `-api-key2`.
        if (/^-[a-z](?=\S*\d)[^\s=:]{4,}$/i.test(part)) {
          next = SECRET.test(part);
          return `${part.slice(0, 2)}•••`;
        }
        return hide(part).replace(PAIR, '$1•••');
      }
      next = SCHEME.test(part) || /:$/.test(part);
      return next ? part : '•••';
    })
    .join('');
}

/** Reads `claude mcp list`, which is meant for people: `name: target - ✓ Connected`. */
export function parseClaudeServers(output: string): McpServer[] {
  return output.split(/\r?\n/).flatMap((line): McpServer[] => {
    const [, name, target, mark, detail] = /^(\S.*?): (.+) - ([^\w\s]) (.+)$/u.exec(line) ?? [];
    if (!name || !target || !mark || !detail) return [];
    const state = /auth/i.test(detail) ? 'needs-login' : /^[✓✔]$/u.test(mark) ? 'ok' : /^[✗✘×]$/u.test(mark) ? 'failed' : 'unknown';
    return [{ name, target: withoutSecrets(target), state, detail }];
  });
}

interface CodexServer {
  name: string;
  enabled: boolean;
  disabled_reason?: string | null;
  transport: { type: string; command?: string; args?: string[]; url?: string };
  auth_status?: string;
}

/** Reads `codex mcp list --json`. */
export function parseCodexServers(output: string): McpServer[] {
  return (JSON.parse(output) as CodexServer[]).map(({ name, enabled, disabled_reason, transport, auth_status }) => ({
    name,
    target: withoutSecrets(transport.url ?? [transport.command, ...(transport.args ?? [])].join(' ')),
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

/** `readOnly` is a file in another encoding, which saving would damage. */
function readText(path: string): { text: string | null; readOnly: boolean } {
  try {
    const content = readFileSync(path);
    const text = content.toString('utf8');
    return { text, readOnly: !Buffer.from(text).equals(content) };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return { text: null, readOnly: false };
    throw error;
  }
}

/** A repository can bring a link in place of the file. It must not lead out of the project. */
function assertInside(cwd: string, path: string): void {
  if (!lstatSync(path, { throwIfNoEntry: false })) return;
  let route = '..';
  try {
    route = relative(realpathSync(cwd), realpathSync(path));
  } catch {
    // A link to something that does not exist.
  }
  if (isAbsolute(route) || route.split(sep)[0] === '..') throw new Error(`${basename(path)} é um link para fora da pasta do projeto.`);
}

function instructionsPath(provider: ProviderId, cwd: string | null): string {
  const { names, home } = FILES[provider];
  let path = '';
  for (const name of names) {
    path = join(cwd ?? home(), name);
    try {
      if (cwd) assertInside(cwd, path);
      if (readText(path).text?.trim()) return path;
    } catch (error) {
      throw new Unreadable(path, error instanceof Error ? error.message : String(error));
    }
  }
  return path;
}

class Unreadable extends Error {
  constructor(
    readonly path: string,
    message: string,
  ) {
    super(message);
  }
}

export function readInstructions(cwd: string | null): Instructions[] {
  return PROVIDER_IDS.flatMap((provider) =>
    (cwd ? (['user', 'project'] as const) : (['user'] as const)).map((scope): Instructions => {
      const folder = scope === 'user' ? null : cwd;
      try {
        const path = instructionsPath(provider, folder);
        return { provider, scope, path, ...readText(path), problem: null };
      } catch (error) {
        if (!(error instanceof Unreadable)) throw error;
        // One that cannot be read does not keep the others from being shown.
        return { provider, scope, path: error.path, text: null, readOnly: true, problem: error.message };
      }
    }),
  );
}

/**
 * `original` is what the user started from. If the file is no longer that, nothing is written.
 * Compares and writes in one go, so of two saves at the same time only the first one counts.
 */
export function writeInstructions(provider: ProviderId, cwd: string | null, original: string | null, text: string): void {
  const path = instructionsPath(provider, cwd);
  const current = readText(path);
  if (current.readOnly) throw new Error(`${basename(path)} está em outra codificação, e salvar estragaria os acentos.`);
  if (current.text !== original) throw new Error(`${basename(path)} mudou no disco desde que foi aberto.`);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
}
