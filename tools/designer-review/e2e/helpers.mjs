// What the scripts of this tool have in common.
import { copyFileSync, cpSync, mkdtempSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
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
  codex: [
    // Before everything else: the words of these prompts mean other things to it.
    ['if (/instant/i.test(input[0].text)) {', () => 'if (/instant/i.test(input[0].text) && !/^# Regras do revisor/.test(input[0].text)) {'],
    ['if (/Resolva os conflitos/.test(prompt)) {', (reply) => `if (/^# Regras do revisor/.test(prompt)) await say(${reply}(prompt));\n  else if (/Resolva os conflitos/.test(prompt)) {`],
    ['await say(`Você disse: ${prompt}`);', (reply) => `await say(${reply}(prompt));`],
  ],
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
 * the one that is signed in, and what it answers. `prepare` gets the profile before it opens.
 */
export async function open({ ai, prepare } = {}) {
  const profile = fakeProfile(ai ? { [ai.provider]: cliThat(ai.provider, ai.answer) } : {});
  prepare?.(profile);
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
  /**
   * A click where someone sees the element. The window is made smaller to fit the screen, and Playwright
   * does not take that into account.
   */
  const press = async (locator) => {
    const { x, y, width, height } = await locator.boundingBox();
    await app.evaluate(async ({ BrowserWindow }, at) => {
      const window = BrowserWindow.getAllWindows().find(({ webContents }) => webContents.getURL().startsWith('http'));
      const [inside, room] = [await window.webContents.executeJavaScript('[innerWidth, innerHeight]'), window.getContentSize()];
      const scale = Math.min(1, room[0] / inside[0], room[1] / inside[1]);
      for (const type of ['mouseDown', 'mouseUp']) window.webContents.sendInputEvent({ type, x: Math.round(at.x * scale), y: Math.round(at.y * scale), button: 'left', clickCount: 1 });
    }, { x: x + width / 2, y: y + height / 2 });
  };
  const failed = async (error, name) => {
    await page.screenshot({ path: join(shots, `designer-review-${name}-failure.png`) }).catch(() => {});
    // What was compared last, which is what tells why.
    const pictures = readdirSync(profile.root, { recursive: true }).filter((path) => path.endsWith('.png')).map((path) => join(profile.root, path));
    pictures.sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs).slice(0, 6).forEach((path, index) => copyFileSync(path, join(shots, `designer-review-${name}-${index}-${basename(path, '.png')}-failure.png`)));
    throw error;
  };
  return { app, page, errors, close, call, choosing, create, press, failed, profile, shot: (name) => page.screenshot({ path: join(shots, `designer-review-${name}.png`) }) };
}
