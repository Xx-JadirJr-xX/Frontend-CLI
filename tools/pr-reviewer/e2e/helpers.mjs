// What the scripts of this tool have in common.
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { addGit, fakeProfile } from '../../../testing/fake-clis.mjs';
import { launchApp, shots } from '../../../testing/launch.mjs';

export const newFolder = () => mkdtempSync(join(tmpdir(), 'pr-reviewer-e2e-'));

/** The stand-in for Codex, that answers a review with what `answer` says. */
function codexThat(answer) {
  // Before everything else: the words of these prompts mean other things to it.
  const changes = [
    ['if (/instant/i.test(input[0].text)) {', 'if (/instant/i.test(input[0].text) && !/^# Regras do revisor/.test(input[0].text)) {'],
    ['/demor/i.test(input[0].text) ? 1500 : 10', '10'],
    ['if (/Resolva os conflitos/.test(prompt)) {', `if (/^# Regras do revisor/.test(prompt)) await say((${answer})(prompt));\n  else if (/Resolva os conflitos/.test(prompt)) {`],
  ];
  return changes.reduce((source, [from, to]) => {
    if (!source.includes(from)) throw new Error('fake-codex.cjs changed, and no longer takes other answers.');
    return source.replace(from, () => to);
  }, readFileSync(new URL('../../../testing/fake-codex.cjs', import.meta.url), 'utf8'));
}

export async function open(answer) {
  const profile = fakeProfile({ codex: codexThat(answer) });
  addGit(profile);
  const { app, page, errors, close } = await launchApp('pr-reviewer', profile);
  page.setDefaultTimeout(30_000);
  const shot = (name) => page.screenshot({ path: join(shots, `pr-reviewer-${name}.png`) });
  const failed = async (error, name) => {
    await shot(`${name}-failure`).catch(() => {});
    throw error;
  };
  return { app, page, errors, close, profile, shot, failed };
}
