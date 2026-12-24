import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import electronPath from 'electron';
import { _electron } from 'playwright-core';
import { endTree } from './processes.mjs';

// No trailing slash: Electron exits at once when its app path ends in a backslash.
export const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
export const shots = fileURLToPath(new URL('../test-results', import.meta.url));

/** The current environment with `env` on top, without variables from an enclosing Claude session. */
export function cleanEnv(env = {}) {
  const replaced = new Set(Object.keys(env).map((key) => key.toUpperCase()));
  const kept = Object.entries(process.env).filter(
    ([key]) => !replaced.has(key.toUpperCase()) && !/^(CLAUDE|ANTHROPIC_BASE_URL|CODEX_COMPANION|ELECTRON_)/.test(key),
  );
  return { ...Object.fromEntries(kept), ...env };
}

/**
 * Starts a built app under Playwright: `workstation` or the name of a tool. `root` is where everything
 * it keeps goes. `executablePath` is a packaged program, in place of what was built here.
 */
export async function launchApp(name, { root: data, env = {} }, args = [], { executablePath = electronPath } = {}) {
  mkdirSync(shots, { recursive: true });
  const app = await _electron.launch({
    executablePath,
    // Without the GPU, other programs using it cannot slow the tests down.
    // And a window behind another one is still drawn: Chromium stops, and a picture of it never comes.
    args: [...(executablePath === electronPath ? [name === 'workstation' ? resolve(root, name) : resolve(root, 'tools', name)] : []), '--disable-gpu', '--disable-features=CalculateNativeWinOcclusion', `--workstation-root=${data}`, ...args],
    env: cleanEnv(env),
    // Playwright would otherwise force the light theme. `E2E_THEME=dark` is for looking at every picture in it.
    colorScheme: process.env.E2E_THEME ?? null,
  });
  // Asked for now: Playwright no longer knows it once the app has quit.
  const child = app.process();
  // What the app itself said, for when a script fails on a machine that nobody sees.
  let said = '';
  child.stderr?.on('data', (chunk) => (said = (said + chunk).slice(-3000)));
  process.once('exit', (code) => code && said && console.log(`[${name}]\n${said}`));
  const page = await app.firstWindow();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => message.type() === 'error' && errors.push(message.text()));
  // On Windows Playwright starts Electron through cmd.exe with a debugger attached, and either can
  // outlive the app. Quitting is checked in shutdown.mjs, which starts the app the way a user does.
  const close = async () => {
    const closed = app.close().then(() => true, () => true);
    if (!(await Promise.race([closed, new Promise((done) => setTimeout(done, 3000))]))) endTree(child.pid);
  };
  return { app, page, errors, close };
}

/**
 * Clicks what only shows while the mouse is over `row`. Windows may tell the page at any moment that the
 * mouse left, because the real one is somewhere else, so the mouse goes there again.
 */
export async function clickUnder(row, button) {
  for (let left = 4; left > 0; left -= 1) {
    await row.hover();
    const isClicked = await button.click({ timeout: 2000 }).then(() => true, (error) => {
      if (error.name !== 'TimeoutError') throw error;
      return false;
    });
    if (isClicked) return;
    await row.page().mouse.move(0, 0);
  }
  await row.hover();
  await button.click();
}
