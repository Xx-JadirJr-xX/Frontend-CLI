// Types, unit tests and build. Of everything, or only of what is named: npm run check -- ai-compare
import { join } from 'node:path';
import { bin, build, chosenApps, folderOf, pool, report, root, run } from './apps.mjs';

const apps = chosenApps();
const all = process.argv.length === 2;
const tsc = bin('typescript', 'bin/tsc');
const vitest = bin('vitest', 'vitest.mjs');
const task = (name, start) => () => start().then((result) => ({ name, ...result }));

const tasks = [
  ...(all || apps.includes('platform')
    ? [
        task('platform: tipos', () => run([tsc, '-p', join(root, 'platform')])),
        task('platform: testes', () => run([vitest, 'run', '--config', join(root, 'platform', 'vitest.config.ts')])),
      ]
    : []),
  task('arquitetura', () => run([vitest, 'run', '--config', join(root, 'tests', 'vitest.config.ts')])),
  ...apps
    .filter((name) => name !== 'platform')
    .flatMap((name) => {
      const folder = folderOf(name);
      return [
        task(`${name}: tipos (main)`, () => run([tsc, '-p', join(folder, 'tsconfig.node.json')])),
        task(`${name}: tipos (interface)`, () => run([tsc, '-p', join(folder, 'tsconfig.web.json')])),
        task(`${name}: testes`, () => run([vitest, 'run', '--config', join(folder, 'vitest.config.ts')])),
        task(`${name}: build`, () => build(name)),
      ];
    }),
];
report(await pool(tasks));
