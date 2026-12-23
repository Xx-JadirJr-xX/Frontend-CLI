import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import type { ProviderId } from '@platform/shared/provider';

/** How to start a CLI without going through a shell. */
export interface CliLaunch {
  command: string;
  /** Arguments that come before the CLI's own arguments. */
  prefixArgs: string[];
  /** What to show the user: the file they would recognise as "the CLI". */
  path: string;
}

export interface LocateOptions {
  env?: NodeJS.ProcessEnv;
  home?: string;
  platform?: NodeJS.Platform;
}

/** Entry points inside the npm packages, tried in order. */
const NPM_ENTRIES: Record<ProviderId, string[][]> = {
  claude: [
    ['@anthropic-ai', 'claude-code', 'bin', 'claude.exe'],
    ['@anthropic-ai', 'claude-code', 'cli.js'],
  ],
  codex: [['@openai', 'codex', 'bin', 'codex.js']],
};

function pathDirs(env: NodeJS.ProcessEnv, platform: NodeJS.Platform): string[] {
  const key = Object.keys(env).find((k) => k.toUpperCase() === 'PATH');
  const raw = key ? env[key] : undefined;
  return (raw ?? '')
    .split(platform === 'win32' ? ';' : ':')
    .map((dir) => dir.trim().replace(/^"|"$/g, ''))
    .filter(Boolean);
}

/**
 * Finds a CLI on this machine.
 *
 * On Windows npm installs `.cmd` shims, which Node refuses to spawn without a
 * shell (EINVAL). Going through a shell would expose arguments to cmd.exe
 * quoting, so the shim is resolved to the program it wraps.
 */
export function locateCli(id: ProviderId, options: LocateOptions = {}): CliLaunch | null {
  const env = options.env ?? process.env;
  const home = options.home ?? homedir();
  const platform = options.platform ?? process.platform;
  const win = platform === 'win32';

  const dirs = [...pathDirs(env, platform), join(home, '.local', 'bin')];
  if (win && env.APPDATA) dirs.push(join(env.APPDATA, 'npm'));

  const findNode = (near: string): string | null => {
    const name = win ? 'node.exe' : 'node';
    return [near, ...dirs].map((dir) => join(dir, name)).find((file) => existsSync(file)) ?? null;
  };

  for (const dir of dirs) {
    const native = join(dir, win ? `${id}.exe` : id);
    if (existsSync(native)) return { command: native, prefixArgs: [], path: native };

    const shim = join(dir, `${id}.cmd`);
    if (!win || !existsSync(shim)) continue;
    for (const parts of NPM_ENTRIES[id]) {
      // Global installs keep packages beside the shim; local ones keep the shim in node_modules/.bin.
      for (const root of [join(dir, 'node_modules'), dirname(dir)]) {
        const entry = join(root, ...parts);
        if (!existsSync(entry)) continue;
        if (entry.endsWith('.exe')) return { command: entry, prefixArgs: [], path: shim };
        const node = findNode(dir);
        if (node) return { command: node, prefixArgs: [entry], path: shim };
      }
    }
  }
  return null;
}
