// Brings FFmpeg into the folder `ffmpeg`, which goes along in the package. A fixed version, checked by its SHA-256.
// Runs by itself after `npm install` here, and again before a build if the folder is not there.
import { createHash, randomBytes } from 'node:crypto';
import { createWriteStream, existsSync, readFileSync } from 'node:fs';
import { mkdir, rename, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { setTimeout as sleep } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';

const VERSION = '9.1';
const BUILD = `ffmpeg-${VERSION}-essentials_build`;
export const SOURCE = {
  version: VERSION,
  url: `https://github.com/GyanD/codexffmpeg/releases/download/${VERSION}/${BUILD}.zip`,
  sha256: 'b9bbbb3acece000cbeec994f856649354e52c773807841e78908374b24d658fd',
  size: 119_467_219,
};
/** What is taken from it. `ffplay` and the documentation are not used. */
const WANTED = { [`${BUILD}/bin/ffmpeg.exe`]: 'ffmpeg.exe', [`${BUILD}/bin/ffprobe.exe`]: 'ffprobe.exe', [`${BUILD}/LICENSE`]: 'LICENSE.txt', [`${BUILD}/README.txt`]: 'README.txt' };

const NOTICE = `FFmpeg ${VERSION}

Estes programas são do projeto FFmpeg (https://ffmpeg.org) e não fazem parte da Dev Workstation,
que só os executa como programas separados. Eles são distribuídos sob a GNU GPL, versão 3.
O texto completo está em LICENSE.txt. Eles vêm sem nenhuma garantia.

Compilação, sem alterações: ${SOURCE.url}
SHA-256 do arquivo:         ${SOURCE.sha256}

Código-fonte correspondente, de graça e para qualquer pessoa:
  Cópia guardada por nós, com as bibliotecas:
                     https://github.com/Xx-JadirJr-xX/Frontend-CLI/releases/tag/ffmpeg-9.1-codigo-fonte
  FFmpeg ${VERSION}: https://ffmpeg.org/releases/ffmpeg-${VERSION}.tar.xz
                     https://github.com/FFmpeg/FFmpeg/commit/74e4393595
  Bibliotecas incluídas e as versões delas: README.txt, nesta pasta
  x264:              https://code.videolan.org/videolan/x264
  x265:              https://github.com/Multicorewareinc/x265
  Como foi compilado: a configuração aparece com "ffmpeg -version"
                      https://www.gyan.dev/ffmpeg/builds/
`;

const HERE = resolve(import.meta.dirname, '..', 'ffmpeg');
/** Written last, so a folder that has it is complete. */
const STAMP = 'origem.json';

export function hasFfmpeg(folder = HERE) {
  try {
    return JSON.parse(readFileSync(join(folder, STAMP), 'utf8')).sha256 === SOURCE.sha256 && Object.values(WANTED).every((file) => existsSync(join(folder, file)));
  } catch {
    return false;
  }
}

async function download(file) {
  const response = await fetch(SOURCE.url);
  if (!response.ok || !response.body) throw new Error(`o servidor respondeu ${response.status}`);
  const hash = createHash('sha256');
  let size = 0;
  const check = new Transform({
    transform(chunk, _, done) {
      size += chunk.length;
      hash.update(chunk);
      done(size > SOURCE.size ? new Error('o arquivo é maior do que deveria') : null, chunk);
    },
  });
  await pipeline(Readable.fromWeb(response.body), check, createWriteStream(file));
  if (hash.digest('hex') !== SOURCE.sha256) throw new Error('o arquivo baixado não é o esperado (SHA-256 diferente)');
}

/** Only what is in `WANTED` is written, always under the name given there. */
async function extract(file, target) {
  // Here and not at the top: it comes from the root of the repository, which may not be installed yet.
  const { openPromise } = await import('yauzl');
  const zip = await openPromise(file, { strictFileNames: true });
  const missing = new Set(Object.keys(WANTED));
  try {
    for await (const entry of zip.eachEntry()) {
      if (!missing.delete(entry.fileName)) continue;
      await pipeline(await zip.openReadStreamPromise(entry), createWriteStream(join(target, WANTED[entry.fileName])));
    }
  } finally {
    zip.close();
  }
  if (missing.size) throw new Error(`falta no pacote: ${[...missing].join(', ')}`);
}

/**
 * Does nothing when it is already there. Safe to run twice at the same time. The build says where
 * the folder is: Vite puts this file inside its configuration, and it no longer knows its own place.
 */
export async function ensureFfmpeg(folder = HERE) {
  if (hasFfmpeg(folder)) {
    // The programs are the same, but what is said about them may have changed since.
    const notice = join(folder, 'LEIA-ME.txt');
    if (!existsSync(notice) || readFileSync(notice, 'utf8') !== NOTICE) await writeFile(notice, NOTICE);
    return;
  }
  console.log(`Baixando o FFmpeg ${SOURCE.version} (${Math.round(SOURCE.size / 1_000_000)} MB)...`);
  const partial = `${folder}.parcial-${randomBytes(4).toString('hex')}`;
  try {
    await mkdir(partial, { recursive: true });
    const zip = join(partial, 'pacote.zip');
    for (let left = 2; ; left -= 1) {
      try {
        await download(zip);
        break;
      } catch (error) {
        if (!left) throw error;
      }
    }
    await extract(zip, partial);
    await rm(zip);
    await writeFile(join(partial, 'LEIA-ME.txt'), NOTICE);
    await writeFile(join(partial, STAMP), JSON.stringify(SOURCE, null, 2));
    // Another run may have finished first, and its programs may already be in use.
    if (hasFfmpeg(folder)) return;
    await rm(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    // An antivirus looks at new programs, and holds them while it does.
    for (let left = 20; ; left -= 1) {
      try {
        await rename(partial, folder);
        break;
      } catch (error) {
        if (!left || !['EPERM', 'EACCES', 'EBUSY'].includes(error.code)) throw error;
        await sleep(250);
      }
    }
  } catch (error) {
    if (hasFfmpeg(folder)) return;
    throw new Error(`Não foi possível preparar o FFmpeg: ${error.message}. Sem ele a ferramenta Vídeo não funciona e não pode ser empacotada. Tente de novo com: node tools/video/scripts/ffmpeg.mjs`, { cause: error });
  } finally {
    await rm(partial, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}

// On Linux it is the one of the system.
if (process.platform === 'win32' && process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  ensureFfmpeg().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
