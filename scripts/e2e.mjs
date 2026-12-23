// Runs the app tests that use fake CLIs. Needs a build.
import { spawn } from 'node:child_process';

// At most a few windows at a time: more than that and they compete for the screen.
const groups = [['environment.mjs', 'background.mjs', 'unsaved.mjs'], ['shell.mjs', 'preview.mjs'], ['chat.mjs', 'workspace.mjs'], ['parallel.mjs', 'git.mjs'], ['git-advanced.mjs', 'shutdown.mjs', 'home.mjs']];

const run = (file) =>
  new Promise((resolve) => {
    const child = spawn(process.execPath, [`e2e/${file}`]);
    let output = '';
    child.stdout.on('data', (chunk) => (output += chunk));
    child.stderr.on('data', (chunk) => (output += chunk));
    child.on('close', (code) => {
      console.log(`--- ${file} (${code === 0 ? 'ok' : 'FALHA'})\n${output.trim()}`);
      resolve(code);
    });
  });

for (const group of groups) {
  const codes = await Promise.all(group.map(run));
  if (codes.some((code) => code !== 0)) process.exitCode = 1;
}
