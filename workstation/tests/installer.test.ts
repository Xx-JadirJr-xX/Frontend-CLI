import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ZipFile } from 'yazl';
import { RUNTIME, type ToolPackage } from '@platform/shared/package';
import { catalogAddress, newest, readCatalog } from '@tool/main/catalog';
import { Installer } from '@tool/main/installer';
import { Runtime } from '@tool/main/runtime';
import { unpack } from '@tool/main/unpack';

let root: string;
let server: Server;
let address: string;
const served = new Map<string, Buffer>();
beforeAll(async () => {
  server = createServer((request, response) => response.end(served.get(request.url!.slice(1))));
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  address = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => server.close());
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'ia-desktop-ins-'));
  return () => rmSync(root, { recursive: true, force: true });
});

async function zip(files: Record<string, string>): Promise<Buffer> {
  const file = new ZipFile();
  for (const [name, text] of Object.entries(files)) file.addBuffer(Buffer.from(text), name);
  file.end();
  const parts: Buffer[] = [];
  for await (const part of file.outputStream) parts.push(part as Buffer);
  return Buffer.concat(parts);
}

async function publish(version: string, manifest: object = {}, extra: Record<string, string> = {}): Promise<ToolPackage> {
  const about = { id: 'video', name: 'Vídeo', version, runtime: RUNTIME };
  const data = await zip({ 'manifest.json': JSON.stringify({ ...about, ...manifest }), 'main/index.js': `// ${version}`, ...extra });
  served.set(version, data);
  return { ...about, url: `${address}/${version}`, size: data.length, sha256: createHash('sha256').update(data).digest('hex') };
}
const install = (installer: Installer, item: ToolPackage) => installer.install(item, () => {}, new AbortController().signal);

describe('instalação', () => {
  it('instala, atualiza, arruma e desinstala', async () => {
    const installer = new Installer(root);
    expect(await installer.find('video')).toBeNull();
    const progress: number[] = [];
    await installer.install(await publish('0.9.0'), (value) => progress.push(value), new AbortController().signal);
    expect(progress.at(-1)).toBe(1);
    await install(installer, await publish('0.10.0'));
    const found = await installer.find('video');
    expect(found?.version).toBe('0.10.0');
    expect(readFileSync(join(found!.path, 'main', 'index.js'), 'utf8')).toBe('// 0.10.0');
    // The one before stays while it may be open.
    await installer.tidy(() => true);
    expect(readdirSync(join(root, 'tools', 'video')).sort()).toEqual(['0.10.0', '0.9.0']);
    writeFileSync(join(root, 'tools', 'video-1.0.0.download'), 'resto');
    // Another tool may be arriving meanwhile.
    await installer.tidy(() => false, (name) => name.startsWith('video-'));
    expect(readdirSync(join(root, 'tools')).sort()).toEqual(['video', 'video-1.0.0.download']);
    await installer.tidy(() => false);
    expect(readdirSync(join(root, 'tools'))).toEqual(['video']);
    expect(readdirSync(join(root, 'tools', 'video'))).toEqual(['0.10.0']);
    await installer.uninstall('video');
    expect(await installer.find('video')).toBeNull();
  });

  it('não deixa nada para trás quando algo está errado', async () => {
    const installer = new Installer(root);
    const item = await publish('1.0.0');
    await expect(install(installer, { ...item, sha256: '0'.repeat(64) })).rejects.toThrow('não chegou inteiro');
    await expect(install(installer, { ...item, size: item.size - 1 })).rejects.toThrow('maior do que deveria');
    await expect(install(installer, { ...item, size: item.size + 1 })).rejects.toThrow('não chegou inteiro');
    await expect(install(installer, await publish('1.0.0', { id: 'image' }))).rejects.toThrow('não é o da ferramenta');
    await expect(install(installer, await publish('1.0.0', { runtime: RUNTIME + 1 }))).rejects.toThrow('não é o da ferramenta');
    const stopped = new AbortController();
    stopped.abort();
    await expect(installer.install(await publish('1.0.0'), () => {}, stopped.signal)).rejects.toThrow();
    expect(await installer.find('video')).toBeNull();
    expect(readdirSync(join(root, 'tools', 'video'))).toEqual([]);
    expect(readdirSync(join(root, 'tools'))).toEqual(['video']);
  });

  it('ignora uma pasta que não está completa', async () => {
    const installer = new Installer(root);
    await install(installer, await publish('1.0.0'));
    mkdirSync(join(root, 'tools', 'video', '2.0.0'));
    expect((await installer.find('video'))?.version).toBe('1.0.0');
  });

  it('não extrai para fora da pasta', async () => {
    // The library that makes the zip refuses such names, so one of the same length is changed afterwards.
    const data = await zip({ 'aa/fora.txt': 'x' });
    for (const [bad, reason] of [['../fora.txt', 'relative path'], ['C:/fora.txt', 'absolute path'], ['aa\\fora.txt', 'invalid characters']] as const) {
      const file = join(root, 'ruim.zip');
      const target = join(root, 'dentro');
      mkdirSync(target, { recursive: true });
      writeFileSync(file, Buffer.from(data.toString('latin1').replaceAll('aa/fora.txt', bad.padEnd(11, 'x').slice(0, 11)), 'latin1'));
      await expect(unpack(file, target), reason).rejects.toThrow();
      expect(readdirSync(target)).toEqual([]);
    }
    expect(existsSync(join(root, 'fora.txt'))).toBe(false);
  });
});

describe('catálogo', () => {
  const official = catalogAddress('');
  const item = { id: 'video', name: 'Vídeo', version: '1.0.0', runtime: RUNTIME, url: 'https://github.com/Xx-JadirJr-xX/Frontend-CLI/releases/download/video-v1.0.0/video-1.0.0.zip', size: 10, sha256: 'a'.repeat(64) };
  const read = (...packages: object[]) => readCatalog({ v: 1, packages }, official);

  it('oferece a mais nova que esta workstation abre', () => {
    const catalog = read(item, { ...item, version: '1.10.0' }, { ...item, version: '1.9.0' }, { ...item, version: '3.0.0', runtime: RUNTIME + 1 });
    expect(newest(catalog, 'video')?.version).toBe('1.10.0');
    expect(newest(catalog, 'image')).toBeNull();
  });

  it('só aceita pacotes do próprio repositório', () => {
    expect(read({ ...item, url: 'https://exemplo.com/video.zip' }, { ...item, url: 'https://github.com/outro/x/releases/download/v/video.zip' }).packages).toEqual([]);
    expect(() => read({ ...item, id: '../fora' })).toThrow();
    expect(() => read({ ...item, version: '1.0' })).toThrow();
    expect(() => catalogAddress('https://exemplo.com/catalog.json')).toThrow('deste computador');
  });
});

describe('motor das ferramentas', () => {
  it('a versão portátil guarda uma cópia de si, uma vez', async () => {
    const temporary = join(root, 'temp');
    mkdirSync(join(temporary, 'resources'), { recursive: true });
    writeFileSync(join(temporary, 'Dev Workstation.exe'), 'programa');
    writeFileSync(join(temporary, 'resources', 'app.asar'), 'app');
    const executable = join(temporary, 'Dev Workstation.exe');
    // The installed version already stays where it is.
    expect(await new Runtime(root, '0.3.0', executable, false).find()).toBe(executable);
    expect(existsSync(join(root, 'runtime'))).toBe(false);

    const runtime = new Runtime(root, '0.3.0', executable, true);
    const [one, other] = await Promise.all([runtime.find(), runtime.find()]);
    expect(one).toBe(join(root, 'runtime', '0.3.0', 'Dev Workstation.exe'));
    expect(other).toBe(one);
    // The temporary folder goes away when the workstation closes.
    rmSync(temporary, { recursive: true });
    expect(readFileSync(join(root, 'runtime', '0.3.0', 'resources', 'app.asar'), 'utf8')).toBe('app');
    expect(await new Runtime(root, '0.3.0', executable, true).find()).toBe(one);

    mkdirSync(join(root, 'runtime', '0.2.9'));
    await new Runtime(root, '0.3.0', executable, true).tidy();
    expect(readdirSync(join(root, 'runtime'))).toEqual(['0.3.0']);
  });
});
