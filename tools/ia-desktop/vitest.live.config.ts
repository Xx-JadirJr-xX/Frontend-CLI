import { mergeConfig } from 'vitest/config';
import { testConfig } from '../../config/app';

/** Talks to the real CLIs with the user's account. Costs tokens, so it is not part of the other tests. */
const config = mergeConfig(testConfig(__dirname), { test: { testTimeout: 200_000, maxConcurrency: 4 } });
config.test!.include = ['tests/live/**/*.live.ts'];
export default config;
