import { writeOffer } from '../../config/agent';
import { appConfig } from '../../config/app';
import { makeReader } from './scripts/reader.mjs';
import { offer } from './src/main/agent/actions';

makeReader();
writeOffer(__dirname, offer);
export default appConfig(__dirname);
