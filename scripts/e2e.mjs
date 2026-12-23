// Runs the app tests that use fake CLIs, at the same time. Needs a build.
import { spawn } from 'node:child_process';
import { readdirSync } from 'node:fs';

const helpers = ['launch.mjs', 'fake-clis.mjs'];
const files = readdirSync('e2e').filter((file) => file.endsWith('.mjs') && !helpers.includes(file) && !file.startsWith('live'));
const codes = await Promise.all(
  files.map(
    (file) =>
      new Promise((resolve) => {
        const child = spawn(process.execPath, [`e2e/${file}`]);
        let output = '';
        child.stdout.on('data', (chunk) => (output += chunk));
        child.stderr.on('data', (chunk) => (output += chunk));
        child.on('close', (code) => {
          console.log(`--- ${file} (${code === 0 ? 'ok' : 'FALHA'})\n${output.trim()}`);
          resolve(code);
        });
      }),
  ),
);
process.exitCode = codes.some((code) => code !== 0) ? 1 : 0;
