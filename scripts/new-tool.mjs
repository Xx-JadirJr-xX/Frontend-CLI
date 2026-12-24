// Starts a tool with everything it needs to open: npm run new-tool -- ai-compare
// It has to be in platform/shared/tools.ts first. An existing file is never replaced.
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { root } from './apps.mjs';

const [id] = process.argv.slice(2);
const list = readFileSync(join(root, 'platform', 'shared', 'tools.ts'), 'utf8');
const found = id && new RegExp(`^  '?${id}'?: \\{ name: '([^']+)', summary: '([^']+)' \\}`, 'm').exec(list);
if (!found) {
  console.error('Diga o nome de uma ferramenta que está em platform/shared/tools.ts.');
  process.exit(1);
}
const [, name, summary] = found;
const pascal = id.split('-').map((part) => part[0].toUpperCase() + part.slice(1)).join('');
const upper = id.replaceAll('-', '_').toUpperCase();
const folder = join(root, 'tools', id);
const model = join(root, 'tools', 'ia-desktop');

const splash = readFileSync(join(root, 'workstation', 'src', 'renderer', 'index.html'), 'utf8').replace(/<title>.*<\/title>/, `<title>${name}</title>`);
const copy = (file) => [file, readFileSync(join(model, file), 'utf8')];

const files = Object.fromEntries([
  ['package.json', `${JSON.stringify({ name: id, productName: name, version: '0.1.0', private: true, description: summary, main: 'out/main/index.js' }, null, 2)}\n`],
  copy('tsconfig.node.json'),
  copy('tsconfig.web.json'),
  copy('electron.vite.config.ts'),
  copy('vitest.config.ts'),
  ['README.md', `# ${name}\n\n${summary}\n\nEm desenvolvimento. O plano está em [PLANO.md](PLANO.md).\n`],
  ['src/renderer/index.html', splash],
  [
    'src/shared/ipc.ts',
    `/** What the interface can ask the main process to do, besides what the platform offers. */
export interface ${pascal}Api {
  ping(): Promise<string>;
}

export const ${upper}_CHANNELS = {
  ping: '${id}:ping',
} as const satisfies Record<keyof ${pascal}Api, string>;
`,
  ],
  [
    'src/main/index.ts',
    `import { runApp } from '@platform/main/app/run';
import icon from '../../assets/icon.png?asset';
import { start${pascal} } from './start';

runApp({ id: '${id}', name: '${name}', version: __VERSION__, folder: __dirname, icon, start: start${pascal} });
`,
  ],
  [
    'src/main/start.ts',
    `import type { AppHost, RunningApp } from '@platform/main/app/run';
import { ${upper}_CHANNELS, type ${pascal}Api } from '@tool/shared/ipc';

/** Builds the services behind the tool. Everything the page sends has to be validated here. */
export function start${pascal}({ register }: AppHost): RunningApp {
  register<${pascal}Api>(${upper}_CHANNELS, { ping: async () => 'pong' });
  return { dispose: async () => {} };
}
`,
  ],
  [
    'src/preload/index.ts',
    `import { expose } from '@platform/preload/expose';
import { ${upper}_CHANNELS } from '@tool/shared/ipc';

expose(${upper}_CHANNELS);
`,
  ],
  [
    'src/renderer/global.d.ts',
    `import type { ${pascal}Api } from '@tool/shared/ipc';

declare global {
  interface AppBridge extends ${pascal}Api {}
}
`,
  ],
  [
    'src/renderer/main.tsx',
    `import '@platform/renderer/styles/index.css';
import './${id}.css';
import { renderApp } from '@platform/renderer/app';
import { ${pascal} } from './${pascal}';

renderApp(${pascal});
`,
  ],
  [`src/renderer/${id}.css`, `/* Only what the common styles do not have yet. */\n`],
  [
    `src/renderer/${pascal}.tsx`,
    `import { ToolFrame } from '@platform/renderer/shell/ToolFrame';

export function ${pascal}() {
  return (
    <ToolFrame name="${name}" commands={[]} searchLabel="Buscar comandos">
      <div className="shell">
        <main className="page">
          <header className="page-head">
            <h1>${name}</h1>
          </header>
          <p>${summary}</p>
        </main>
      </div>
    </ToolFrame>
  );
}
`,
  ],
  [
    'e2e/open.mjs',
    `// Opens the built tool.
import assert from 'node:assert/strict';
import { fakeProfile } from '../../../testing/fake-clis.mjs';
import { launchApp } from '../../../testing/launch.mjs';

const { page, errors, close } = await launchApp('${id}', fakeProfile({}));
try {
  await page.getByRole('heading', { name: '${name}' }).waitFor({ timeout: 30_000 });
  assert.equal(await page.evaluate(() => window.app.ping()), 'pong');
  assert.deepEqual(errors, []);
  console.log('ok abre');
} finally {
  await close();
}
`,
  ],
]);

for (const [file, text] of Object.entries(files)) {
  const path = join(folder, file);
  if (existsSync(path)) continue;
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
}
mkdirSync(join(folder, 'assets'), { recursive: true });
for (const file of ['icon.svg', 'icon.png']) if (!existsSync(join(folder, 'assets', file))) copyFileSync(join(root, 'build', file), join(folder, 'assets', file));
console.log(`tools/${id} pronta. Abra com: npm run dev -- ${id}`);
