// Runs every static check at the same time and prints only what failed.
import { spawn } from 'node:child_process';

const checks = {
  'tipos (main)': 'npx tsc -p tsconfig.node.json --noEmit',
  'tipos (interface)': 'npx tsc -p tsconfig.web.json --noEmit',
  testes: 'npx vitest run',
  build: 'npx electron-vite build',
};

const results = await Promise.all(
  Object.entries(checks).map(
    ([name, command]) =>
      new Promise((resolve) => {
        const started = Date.now();
        const child = spawn(command, { shell: true });
        let output = '';
        child.stdout.on('data', (chunk) => (output += chunk));
        child.stderr.on('data', (chunk) => (output += chunk));
        child.on('close', (code) => resolve({ name, code, output, seconds: (Date.now() - started) / 1000 }));
      }),
  ),
);

for (const { name, code, seconds } of results) console.log(`${code === 0 ? 'ok   ' : 'FALHA'} ${name} (${seconds.toFixed(1)} s)`);
for (const { name, code, output } of results) if (code !== 0) console.log(`\n--- ${name}\n${output}`);
process.exitCode = results.some(({ code }) => code !== 0) ? 1 : 0;
