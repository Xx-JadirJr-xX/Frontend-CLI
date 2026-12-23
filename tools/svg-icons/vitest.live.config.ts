import { mergeConfig } from 'vitest/config';
import { testConfig } from '../../config/app';

/** Uses the account of whoever runs it: npx vitest run --config tools/svg-icons/vitest.live.config.ts */
const config = mergeConfig(testConfig(__dirname), { test: { testTimeout: 300_000 } });
config.test!.include = ['tests/live/*.live.ts'];
export default config;
