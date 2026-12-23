import { testConfig } from '../config/app';

const config = testConfig(__dirname);
export default { ...config, test: { ...config.test, include: ['*.test.ts'] } };
