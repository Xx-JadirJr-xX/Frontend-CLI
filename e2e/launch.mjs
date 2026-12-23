import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import electronPath from 'electron';
import { _electron } from 'playwright-core';

// No trailing slash: Electron exits at once when its app path ends in a backslash.
export const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
export const shots = fileURLToPath(new URL('../test-results/', import.meta.url));

/** Starts the built app as a user would, without variables from an enclosing Claude session. */
export async function launchApp({ userData, env = {} } = {}) {
  mkdirSync(shots, { recursive: true });
  const replaced = new Set(Object.keys(env).map((key) => key.toUpperCase()));
  const clean = Object.fromEntries(
    Object.entries(process.env).filter(
      ([key]) =>
        !replaced.has(key.toUpperCase()) && !/^(CLAUDE|ANTHROPIC_BASE_URL|CODEX_COMPANION|ELECTRON_)/.test(key),
    ),
  );
  const app = await _electron.launch({
    executablePath: electronPath,
    args: [root, ...(userData ? [`--user-data-dir=${userData}`] : [])],
    env: { ...clean, ...env },
  });
  const page = await app.firstWindow();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => message.type() === 'error' && errors.push(message.text()));
  const close = () =>
    Promise.race([
      app.close(),
      new Promise((_, reject) => setTimeout(() => reject(new Error('O app não encerrou em 8 s.')), 8000).unref()),
    ]).catch((error) => {
      app.process().kill();
      throw error;
    });
  return { app, page, errors, close };
}
