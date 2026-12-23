import { resolve } from 'node:path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { alias: Object.fromEntries(['platform', 'tools', 'app'].map((name) => [`@${name}`, resolve(__dirname, 'src', name)])) },
  test: { include: ['tests/**/*.test.ts'], environment: 'node', testTimeout: 60_000, hookTimeout: 60_000 },
});
