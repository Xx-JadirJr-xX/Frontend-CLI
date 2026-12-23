import { resolve } from 'node:path';
import { defineConfig } from 'vitest/config';

/** Talks to the real CLIs with the user's account. Costs tokens, so it is not part of `npm test`. */
export default defineConfig({
  resolve: { alias: { '@shared': resolve(__dirname, 'src/shared') } },
  test: { include: ['tests/live/**/*.live.ts'], testTimeout: 200_000, hookTimeout: 60_000, maxConcurrency: 4 },
});
