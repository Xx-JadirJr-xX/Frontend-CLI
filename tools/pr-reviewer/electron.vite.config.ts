import { writeOffer } from '../../config/agent';
import { appConfig } from '../../config/app';
import { makeDriver } from './scripts/driver.mjs';
import { offer } from './src/main/agent/actions';

makeDriver();
writeOffer(__dirname, offer);
export default appConfig(__dirname);
