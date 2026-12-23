// What the scripts of this tool have in common.
import { cpSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fakeProfile } from '../../../testing/fake-clis.mjs';
import { launchApp, shots } from '../../../testing/launch.mjs';

export const fixture = (name) => fileURLToPath(new URL(`../tests/fixtures/${name}`, import.meta.url));
export const newFolder = () => mkdtempSync(join(tmpdir(), 'designer-review-e2e-'));
export function copyOf(name) {
  const folder = newFolder();
  cpSync(fixture(name), folder, { recursive: true });
  return folder;
}

/**
 * Opens the tool. `call` asks the main process directly, for what is not about the interface. `answers`
 * is what the windows of the system answer.
 */
export async function open({ codex } = {}) {
  const source = codex && readFileSync(new URL('../../../testing/fake-codex.cjs', import.meta.url), 'utf8').replace('await say(`Você disse: ${prompt}`);', `await say((${codex.toString()})(prompt));`);
  if (codex && !source.includes(codex.toString())) throw new Error('The fake Codex changed, and no longer takes other answers.');
  const profile = fakeProfile(source ? { codex: source } : {});
  const { app, page, errors, close } = await launchApp('designer-review', profile);
  page.setDefaultTimeout(30_000);
  const call = (name, ...args) => page.evaluate(([method, values]) => window.app[method](...values), [name, args]);
  const choosing = (path) => app.evaluate(({ dialog }, chosen) => {
    dialog.showOpenDialog = async () => ({ filePaths: [chosen] });
  }, path);
  const create = async (path, target, kind = 'folder') => {
    await choosing(path);
    const { id } = await call('chooseReference', kind);
    return call('createProject', { name: 'Loja', reference: { choice: id }, target });
  };
  const failed = async (error, name) => {
    await page.screenshot({ path: join(shots, `designer-review-${name}-failure.png`) }).catch(() => {});
    throw error;
  };
  return { app, page, errors, close, call, choosing, create, failed, profile, shot: (name) => page.screenshot({ path: join(shots, `designer-review-${name}.png`) }) };
}
