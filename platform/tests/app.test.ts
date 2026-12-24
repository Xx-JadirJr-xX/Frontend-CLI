import { EventEmitter } from 'node:events';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { placesOf } from '@platform/main/app/places';
import { Presence, readRunning } from '@platform/main/app/running';
import { showSoon } from '@platform/main/app/show-soon';
import { Folders } from '@platform/main/folders';
import { replaceFile } from '@platform/main/replace-file';
import { SettingsFile } from '@platform/main/settings';
import { compareVersions } from '@platform/shared/package';

vi.mock('electron', () => ({ app: {}, dialog: {} }));

let dir: string;
beforeEach(() => (dir = mkdtempSync(join(tmpdir(), 'ia-desktop-app-'))));
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe('pastas de dados', () => {
  const places = { root: join(tmpdir(), 'Dev Workstation'), former: join(tmpdir(), 'IA Desktop') };
  const having = (...folders: string[]) => (path: string) => folders.some((folder) => path === join(folder, 'ia-desktop.db'));

  it('cada ferramenta tem a sua, dentro da comum', () => {
    expect(placesOf('video', places, () => true)).toEqual({ root: places.root, data: join(places.root, 'data', 'video') });
    expect(placesOf('ia-desktop', places, () => false).data).toBe(join(places.root, 'data', 'ia-desktop'));
  });

  it('o IA Desktop continua onde já estava', () => {
    expect(placesOf('ia-desktop', places, having(places.former)).data).toBe(places.former);
    expect(placesOf('ia-desktop', places, having(places.root, places.former)).data).toBe(places.root);
    // Opening an old version later does not change where the new one keeps its data.
    expect(placesOf('ia-desktop', places, having(join(places.root, 'data', 'ia-desktop'), places.former)).data).toBe(join(places.root, 'data', 'ia-desktop'));
  });
});

it('sabe quais ferramentas estão abertas', () => {
  expect(readRunning(dir)).toEqual({});
  const presence = new Presence(dir, 'video');
  expect(readRunning(dir)).toEqual({ video: null });
  presence.set({ text: 'convertendo', tone: 'info' });
  // One that crashed, and a damaged file.
  writeFileSync(join(dir, 'running', 'image.json'), JSON.stringify({ pid: 2 ** 30, activity: null }));
  writeFileSync(join(dir, 'running', 'svg-icons.json'), '{');
  expect(readRunning(dir)).toEqual({ video: { text: 'convertendo', tone: 'info' } });
  presence.clear();
  expect(readRunning(dir)).toEqual({});
});

it('confiar em uma pasta vale para todas as ferramentas', () => {
  const [one, other] = [new Folders(dir), new Folders(dir)];
  const isWindows = process.platform === 'win32';
  one.trust('C:\\Loja\\', 5);
  one.trust('C:\\Copia', 0);
  other.trust(isWindows ? 'c:/loja' : 'C:\\Loja', 9);
  // On Linux it is the name of another folder, which nobody trusted.
  expect(other.isTrusted('C:\\LOJA')).toBe(isWindows);
  expect(other.isTrusted('C:\\Loja')).toBe(true);
  expect(other.isTrusted('C:\\Loja\\sub')).toBe(false);
  // A copy made by a tool is trusted, but is not offered as a project.
  expect(other.isTrusted('C:\\Copia')).toBe(true);
  expect(one.recent()).toEqual(['C:\\Loja\\']);
  one.close();
  other.close();
});

it('duas ferramentas mudam as configurações sem se atropelar', async () => {
  const file = join(dir, 'settings.json');
  const told = vi.fn();
  const [one, other] = [new SettingsFile(file, () => {}), new SettingsFile(file, told)];
  const stop = other.follow(50);
  one.update({ theme: 'dark' });
  other.update({ textSize: 16 });
  expect(new SettingsFile(file, () => {}).get()).toMatchObject({ theme: 'dark', textSize: 16 });
  told.mockClear();
  one.update({ codeSize: 18 });
  await vi.waitFor(() => expect(told).toHaveBeenCalledWith(expect.objectContaining({ codeSize: 18, theme: 'dark' })), 5000);
  stop();
});

it('percebe o que outra ferramenta mudou enquanto esta abria', async () => {
  const file = join(dir, 'settings.json');
  const [one, other] = [new SettingsFile(file, () => {}), new SettingsFile(file, () => {})];
  // Between reading the file and beginning to follow it.
  one.update({ theme: 'dark' });
  const stop = other.follow(20);
  await vi.waitFor(() => expect(other.get().theme).toBe('dark'), 3000);
  stop();
});

it('mostra a janela mesmo quando o primeiro desenho demora', () => {
  vi.useFakeTimers();
  try {
    const create = () => {
      const window = Object.assign(new EventEmitter(), { show: vi.fn(() => window.emit('show')), isDestroyed: () => false });
      showSoon(window as never, 1000);
      return window;
    };
    const [drawn, late, opened, closed] = [create(), create(), create(), create()];
    const times = () => [drawn, late, opened, closed].map(({ show }) => show.mock.calls.length);
    drawn.emit('ready-to-show');
    // By the shortcut, or by opening the program again.
    opened.emit('show');
    closed.emit('closed');
    vi.advanceTimersByTime(999);
    expect(times()).toEqual([1, 0, 0, 0]);
    vi.advanceTimersByTime(1);
    expect(times()).toEqual([1, 1, 0, 0]);
    // The user may have put it aside since, and it stays that way.
    for (const window of [late, opened]) window.emit('ready-to-show');
    vi.advanceTimersByTime(5000);
    expect(times()).toEqual([1, 1, 0, 0]);
  } finally {
    vi.useRealTimers();
  }
});

it('insiste quando o Windows segura o arquivo por um instante', () => {
  const failing = (times: number, code: string) => vi.fn(() => {
    if (times-- > 0) throw Object.assign(new Error(code), { code });
  });
  const held = failing(3, 'EPERM');
  replaceFile('a', 'b', held);
  expect(held).toHaveBeenCalledTimes(4);
  expect(() => replaceFile('a', 'b', failing(99, 'EBUSY'))).toThrow('EBUSY');
  const missing = failing(1, 'ENOENT');
  expect(() => replaceFile('a', 'b', missing)).toThrow('ENOENT');
  expect(missing).toHaveBeenCalledTimes(1);
});

it('compara versões por número', () => {
  expect(compareVersions('0.10.0', '0.9.9')).toBeGreaterThan(0);
  expect(compareVersions('1.0.0', '1.0.0')).toBe(0);
  expect(compareVersions('1.0.2', '1.1.0')).toBeLessThan(0);
});
