import { chmodSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { pathOfShell, useShellPath } from '../main/app/shell-path';

const shell = (body: string) => {
  const file = join(mkdtempSync(join(tmpdir(), 'shell-')), 'shell');
  writeFileSync(file, `#!/bin/sh\n${body}\n`);
  chmodSync(file, 0o755);
  return file;
};

describe.runIf(process.platform === 'linux')('PATH de um programa aberto pelo menu', () => {
  // As the files of the user do: they print, and put folders in the PATH.
  const noisy = `echo 'Bem-vindo!'; PATH="/casa/.nvm/bin:node_modules/.bin:.:$PATH"; shift; eval "$1"; echo 'tchau'`;

  it('é o do terminal, sem o que ele escreve em volta', async () => {
    expect(await pathOfShell(shell(noisy), { PATH: '/usr/bin' })).toBe('/casa/.nvm/bin:node_modules/.bin:.:/usr/bin');
    // Without what depends on where a command runs.
    const env: NodeJS.ProcessEnv = { SHELL: shell(noisy), PATH: '/usr/bin' };
    await useShellPath(env);
    expect(env.PATH).toBe('/casa/.nvm/bin:/usr/bin');
    // The tools it opens do not ask again.
    env.SHELL = shell('exit 1');
    await useShellPath(env);
    expect(env.PATH).toBe('/casa/.nvm/bin:/usr/bin');
  });

  it('fica como está se o terminal falha ou demora', async () => {
    expect(await pathOfShell(shell('exit 1'), {})).toBeNull();
    expect(await pathOfShell('/nao/existe', {})).toBeNull();
    expect(await pathOfShell(shell('exec sleep 20'), { PATH: '/usr/bin:/bin' }, 300)).toBeNull();
    const env: NodeJS.ProcessEnv = { SHELL: shell('exit 1'), PATH: '/usr/bin', TERM: undefined };
    await useShellPath(env);
    expect(env.PATH).toBe('/usr/bin');
  });

  it('de um terminal, já veio certo', async () => {
    const env: NodeJS.ProcessEnv = { SHELL: shell(noisy), PATH: '.::/usr/bin', TERM: 'xterm' };
    await useShellPath(env);
    expect(env.PATH).toBe('/usr/bin');
    // An empty one would mean the folder where the command runs.
    env.PATH = 'node_modules/.bin';
    await useShellPath(env);
    expect(env.PATH).toContain('/usr/bin');
  });
});
