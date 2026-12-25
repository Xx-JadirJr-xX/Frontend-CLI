import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'electron-vite';
import { defineConfig as defineTests } from 'vitest/config';

/** Vite's dev server needs inline scripts and a websocket, which the shipped CSP forbids. */
const relaxCspInDev = {
  name: 'relax-csp-in-dev',
  apply: 'serve' as const,
  transformIndexHtml: (html: string) => html.replace(/<meta\s+http-equiv="Content-Security-Policy"[\s\S]*?\/>/, ''),
};

const root = join(__dirname, '..');
const aliasOf = (folder: string) => ({ '@platform': join(root, 'platform'), '@tool': join(folder, 'src') });

interface AppPackage {
  /** Libraries that go along as they are, in place of inside the built files. The ones with native parts have to. */
  external?: string[];
  /** The ones of only one system. */
  only?: Partial<Record<NodeJS.Platform, { external?: string[] }>>;
}

const packageOf = (folder: string) => JSON.parse(readFileSync(join(folder, 'package.json'), 'utf8')) as unknown;
/** They all go out together, so they have one version. */
const { version } = packageOf(join(root, 'workstation')) as { version: string };

/** How the workstation and every tool are built. `folder` is the one with their package.json. `programs` are other files that run by themselves, by name. */
export function appConfig(folder: string, programs: Record<string, string> = {}) {
  const { external: common = [], only = {} } = packageOf(folder) as AppPackage;
  const external = [...common, ...Object.values(only).flatMap((part) => part.external ?? [])];
  const shared = { resolve: { alias: aliasOf(folder), dedupe: ['react', 'react-dom', 'zustand'] }, define: { __VERSION__: JSON.stringify(version), __BUILD__: JSON.stringify(Date.now().toString(36)) } };
  const input = (path: string, more: Record<string, string> = {}) => ({ rollupOptions: { input: Object.fromEntries(Object.entries({ index: path, ...more }).map(([name, file]) => [name, join(folder, 'src', file)])), external } });
  return defineConfig({
    main: { ...shared, build: { ...input('main/index.ts', programs), externalizeDeps: false } },
    preload: { ...shared, build: { ...input('preload/index.ts'), externalizeDeps: false } },
    renderer: { ...shared, root: join(folder, 'src', 'renderer'), build: { ...input('renderer/index.html'), outDir: join(folder, 'out', 'renderer') }, plugins: [react(), relaxCspInDev] },
  });
}

/** The unit tests of an app, in its folder `tests`. */
export function testConfig(folder: string) {
  return defineTests({
    root: folder,
    resolve: { alias: aliasOf(folder) },
    test: { include: ['tests/**/*.test.ts'], environment: 'node', testTimeout: 60_000, hookTimeout: 60_000, passWithNoTests: true },
  });
}
