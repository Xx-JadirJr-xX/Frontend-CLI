import { mergeConfig } from 'vitest/config';
import { testConfig } from '../../config/app';

/** Talks to the real Codex with the user's account. Costs tokens, so it is not part of the other tests. */
const config = mergeConfig(testConfig(__dirname), { test: { testTimeout: 280_000 } });
config.test!.include = ['tests/live/**/*.live.ts'];
export default config;
