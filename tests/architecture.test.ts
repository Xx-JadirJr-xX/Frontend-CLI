import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { describe, expect, it } from 'vitest';
import { RUNTIME } from '@platform/shared/package';
import { TOOL_IDS } from '@platform/shared/tools';

const root = resolve(__dirname, '..');
const tools = readdirSync(join(root, 'tools'));
const zones = ['platform', 'workstation', ...tools.map((id) => join('tools', id))];

const sources = zones.flatMap((zone) => {
  const folder = zone === 'platform' ? join(root, zone) : join(root, zone, 'src');
  return readdirSync(folder, { recursive: true, encoding: 'utf8' })
    .filter((file) => /\.tsx?$/.test(file) && !file.startsWith('tests') && !file.endsWith('.config.ts'))
    .map((file) => ({ zone, file: join(folder, file) }));
});

/** The app a file belongs to, and the part of it: `main`, `renderer`, `preload` or `shared`. */
function placeOf(file: string): { zone: string; part: string } {
  const path = relative(root, file);
  const zone = zones.find((name) => path.startsWith(name + sep)) ?? 'fora';
  const [first = '', second = ''] = path.slice(zone.length + 1).split(sep);
  return { zone, part: first === 'src' ? second : first };
}

/** What a file brings in from this repository. */
const crossings = sources.flatMap(({ zone, file }) =>
  [...readFileSync(file, 'utf8').matchAll(/(?:from|import)\s*\(?\s*'((?:\.|@platform\/|@tool\/)[^']*)'/g)].map(([, target = '']) => {
    const path = target.startsWith('@platform/') ? join(root, 'platform', target.slice(10)) : target.startsWith('@tool/') ? join(root, zone, 'src', target.slice(6)) : resolve(dirname(file), target);
    return { file: relative(root, file), target: relative(root, path), from: placeOf(file), to: placeOf(path) };
  }),
);
const code = crossings.filter(({ target }) => !/\.(?:png|svg)\?/.test(target));

describe('arquitetura', () => {
  it('a plataforma não conhece a workstation nem as ferramentas', () => {
    expect(code.filter(({ from, to }) => from.zone === 'platform' && to.zone !== 'platform')).toEqual([]);
  });

  it('cada aplicativo só usa a plataforma e a si mesmo', () => {
    expect(code.filter(({ from, to }) => to.zone !== 'platform' && to.zone !== from.zone)).toEqual([]);
  });

  it('a página e o processo principal só se encontram em shared', () => {
    const apart = ({ from, to }: (typeof code)[number]) => (from.part === 'renderer' && ['main', 'preload'].includes(to.part)) || (from.part === 'main' && to.part === 'renderer') || (from.part === 'shared' && to.part !== 'shared');
    expect(code.filter(apart)).toEqual([]);
  });

  it('toda ferramenta tem os próprios arquivos e está na lista', () => {
    const known: readonly string[] = TOOL_IDS;
    for (const id of tools) {
      expect(known).toContain(id);
      const missing = ['package.json', 'README.md', 'assets/icon.png', 'src/main/index.ts', 'src/preload/index.ts', 'src/renderer/index.html'].filter((file) => !existsSync(join(root, 'tools', id, file)));
      expect({ id, missing }).toEqual({ id, missing: [] });
      expect(readFileSync(join(root, 'tools', id, 'src', 'main', 'index.ts'), 'utf8')).toContain(`id: '${id}'`);
    }
  });

  it('o motor declarado é o do Electron usado', () => {
    const { version } = JSON.parse(readFileSync(join(root, 'node_modules', 'electron', 'package.json'), 'utf8')) as { version: string };
    expect(RUNTIME).toBe(Number(version.split('.')[0]));
  });
});
