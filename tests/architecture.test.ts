import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { describe, expect, it } from 'vitest';
import { PLATFORM_CHANNELS } from '@platform/shared/ipc';
import { TOOL_IDS, TOOLS } from '@platform/shared/tools';
import { ATTACH_PATH_CHANNEL, IA_DESKTOP_CHANNELS } from '@tools/ia-desktop/shared/ipc';

const root = resolve('src');
const sources = readdirSync(root, { recursive: true, encoding: 'utf8' }).filter((file) => /\.tsx?$/.test(file));

/** `platform`, `app` or `tools/<name>`, and the part of it: `main`, `renderer`, `preload` or `shared`. */
function placeOf(file: string): { zone: string; part: string } {
  const [first = '', ...rest] = file.split(sep);
  return first === 'tools' ? { zone: `tools/${rest[0]}`, part: rest[1] ?? '' } : { zone: first, part: rest[0] ?? '' };
}

/** What a file brings in from this project. */
function importsOf(file: string): string[] {
  const text = readFileSync(join(root, file), 'utf8');
  return [...text.matchAll(/(?:from|import)\s*\(?\s*'((?:\.|@(?:platform|tools|app)\/)[^']*)'/g)].map(([, target]) =>
    target!.startsWith('@') ? target!.slice(1).split('/').join(sep) : relative(root, resolve(root, dirname(file), target!)),
  );
}

const crossings = sources.flatMap((file) => importsOf(file).map((target) => ({ file, from: placeOf(file), to: placeOf(target), target })));

describe('arquitetura', () => {
  it('a plataforma não conhece as ferramentas nem o app', () => {
    expect(crossings.filter(({ from, to }) => from.zone === 'platform' && to.zone !== 'platform')).toEqual([]);
  });

  it('uma ferramenta só usa a plataforma e a si mesma', () => {
    expect(crossings.filter(({ from, to }) => from.zone.startsWith('tools/') && to.zone !== 'platform' && to.zone !== from.zone)).toEqual([]);
  });

  it('a página e o processo principal só se encontram em shared', () => {
    const apart = ({ from, to }: (typeof crossings)[number]) => (from.part === 'renderer' && to.part === 'main') || (from.part === 'main' && to.part === 'renderer') || (from.part === 'shared' && to.part !== 'shared');
    expect(crossings.filter(apart)).toEqual([]);
  });

  it('nenhum canal se repete entre as ferramentas', () => {
    const methods = [PLATFORM_CHANNELS, IA_DESKTOP_CHANNELS].flatMap((channels) => Object.keys(channels));
    const channels = [ATTACH_PATH_CHANNEL, ...Object.values(PLATFORM_CHANNELS), ...Object.values(IA_DESKTOP_CHANNELS)];
    expect(new Set(methods).size).toBe(methods.length);
    expect(new Set(channels).size).toBe(channels.length);
  });

  it('toda ferramenta pronta tem uma pasta', () => {
    const ready: string[] = TOOL_IDS.filter((id) => TOOLS[id].status === 'ready');
    expect(ready.sort()).toEqual(readdirSync(join(root, 'tools')).sort());
  });
});
