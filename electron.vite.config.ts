import { resolve } from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'electron-vite';

/** Vite's dev server needs inline scripts and a websocket, which the shipped CSP forbids. */
const relaxCspInDev = {
  name: 'relax-csp-in-dev',
  apply: 'serve' as const,
  transformIndexHtml: (html: string) =>
    html.replace(/<meta\s+http-equiv="Content-Security-Policy"[\s\S]*?\/>/, ''),
};

const alias = Object.fromEntries(['platform', 'tools', 'app'].map((name) => [`@${name}`, resolve(__dirname, 'src', name)]));
const input = (path: string) => ({ rollupOptions: { input: { index: resolve(__dirname, 'src/app', path) } } });

export default defineConfig({
  main: { resolve: { alias }, build: input('main/index.ts') },
  preload: { resolve: { alias }, build: input('preload/index.ts') },
  renderer: {
    root: 'src/app/renderer',
    resolve: { alias },
    build: input('renderer/index.html'),
    plugins: [react(), relaxCspInDev],
  },
});
