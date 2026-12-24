import { appConfig } from '../../config/app';
import { makeReader } from './scripts/reader.mjs';

makeReader();
export default appConfig(__dirname);
