import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { removeDownloads } from '@tool/main/downloads';
import { Runtime } from '@tool/main/runtime';

let root: string;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'workstation-'));
  return () => rmSync(root, { recursive: true, force: true });
});
const write = (path: string, text: string) => {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), text);
  return join(root, path);
};

describe('motor das ferramentas', () => {
  it('a versão portátil guarda uma cópia de si com as ferramentas, uma vez', async () => {
    const executable = write('temp/Dev Workstation.exe', 'programa');
    write('temp/resources/app.asar', 'app');
    write('temp/resources/tools/video/out/main/index.js', 'vídeo');
    // The installed version already stays where it is.
    expect(await new Runtime(root, '0.5.0-b', executable, false).find()).toBe(executable);
    expect(existsSync(join(root, 'runtime'))).toBe(false);

    const runtime = new Runtime(root, '0.5.0-b', executable, true);
    const [one, other] = await Promise.all([runtime.find(), runtime.find()]);
    expect(one).toBe(join(root, 'runtime', '0.5.0-b', 'Dev Workstation.exe'));
    expect(other).toBe(one);
    // The temporary folder goes away when the workstation closes.
    rmSync(join(root, 'temp'), { recursive: true });
    expect(readFileSync(join(root, 'runtime/0.5.0-b/resources/tools/video/out/main/index.js'), 'utf8')).toBe('vídeo');
    expect(await new Runtime(root, '0.5.0-b', executable, true).find()).toBe(one);
  });

  it('outro build da mesma versão tem a própria cópia, e o resto sai', async () => {
    const executable = write('temp/Dev Workstation.exe', 'novo');
    write('runtime/0.4.0/Dev Workstation.exe', 'antigo');
    write('runtime/0.5.0-a/Dev Workstation.exe', 'outro build');
    // Closed in the middle of a copy.
    write('runtime/0.5.0-b.123.partial/Dev Workstation.exe', 'metade');
    write('runtime/0.3.1.old/Dev Workstation.exe', 'resto');
    write('runtime/do-usuario/nota.txt', 'x');
    write('runtime/backup.old/nota.txt', 'x');
    const runtime = new Runtime(root, '0.5.0-b', executable, true);
    expect(readFileSync(await runtime.find(), 'utf8')).toBe('novo');
    await runtime.tidy();
    expect(readdirSync(join(root, 'runtime')).sort()).toEqual(['0.5.0-b', 'backup.old', 'do-usuario']);
  });
});

describe('o que as versões anteriores baixaram', () => {
  it('sai, e o que o usuário fez fica', async () => {
    write('tools/video/0.1.1/main/index.js', 'x');
    write('tools/catalog.json', '{}');
    write('data/video/projeto.json', 'meu');
    await removeDownloads(root);
    expect(readdirSync(root)).toEqual(['data']);
    expect(readFileSync(join(root, 'data/video/projeto.json'), 'utf8')).toBe('meu');
    await removeDownloads(root);
  });

  it('espera quando há uma ferramenta aberta, que pode ser uma daquelas', async () => {
    write('tools/video/0.1.1/main/index.js', 'x');
    const open = (id: string) => write(`running/${id}.json`, JSON.stringify({ pid: process.pid, activity: null }));
    open('workstation');
    const video = open('video');
    await removeDownloads(root);
    expect(existsSync(join(root, 'tools/video/0.1.1/main/index.js'))).toBe(true);
    rmSync(video);
    await removeDownloads(root);
    expect(existsSync(join(root, 'tools'))).toBe(false);
  });
});
