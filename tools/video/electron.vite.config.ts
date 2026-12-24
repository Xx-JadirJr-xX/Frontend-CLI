import { join } from 'node:path';
import { appConfig } from '../../config/app';
import { ensureFfmpeg } from './scripts/ffmpeg.mjs';

export default async () => {
  // Every way to run or to pack the tool passes here, and none of them works without it.
  // On Linux it is the one of the system.
  if (process.platform === 'win32') await ensureFfmpeg(join(__dirname, 'ffmpeg'));
  return appConfig(__dirname);
};
