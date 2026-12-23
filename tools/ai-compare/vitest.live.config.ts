import { testConfig } from '../../config/app';

/** Talks to the real Codex with the user's account. Costs tokens, so it is not part of the other tests. */
const config = testConfig(__dirname);
export default { ...config, test: { ...config.test, include: ['tests/live/**/*.live.ts'], testTimeout: 200_000 } };
