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

/** Where each stand-in for a CLI decides what to say. */
const REPLIES = {
  codex: [['await say(`Você disse: ${prompt}`);', (reply) => `await say(${reply}(prompt));`]],
  claude: [
    ['let answer = `Claude ouviu: ${text.slice(0, 60)}`;', (reply) => `let answer = ${reply}(text);`],
    // Tells about the pictures the way the other one does.
    ["message.message.content.map((part) => part.text).join('')", () => "message.message.content.map((part) => part.text ?? '').join('') + ` [${message.message.content.filter((part) => part.type === 'image').length} imagem recebida]`"],
  ],
};
function cliThat(provider, answer) {
  return REPLIES[provider].reduce((source, [from, to]) => {
    if (!source.includes(from)) throw new Error(`fake-${provider}.cjs changed, and no longer takes other answers.`);
    return source.replace(from, () => to(`(${answer})`));
  }, readFileSync(new URL(`../../../testing/fake-${provider}.cjs`, import.meta.url), 'utf8'));
}

/**
 * Opens the tool. `call` asks the main process directly, for what is not about the interface. `ai` is
 * the one that is signed in, and what it answers.
 */
export async function open({ ai } = {}) {
  const profile = fakeProfile(ai ? { [ai.provider]: cliThat(ai.provider, ai.answer) } : {});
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
