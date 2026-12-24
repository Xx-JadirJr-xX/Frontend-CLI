import { expect, it, vi } from 'vitest';
import { isInterfaceFile } from '@platform/main/app/secure-interface';

vi.mock('electron', () => ({ session: {} }));

it('a interface só alcança os próprios arquivos', () => {
  const isWindows = process.platform === 'win32';
  const folder = isWindows ? 'C:\\app\\out\\renderer' : '/app/out/renderer';
  const place = isWindows ? 'file:///C:/app' : 'file:///app';
  expect(isInterfaceFile(`${place}/out/renderer/assets/a%20b.js?v=1`, folder)).toBe(true);
  expect(isInterfaceFile(`${place}/out/main/index.js`, folder)).toBe(false);
  expect(isInterfaceFile(`${place}/out/renderer/../../segredo.txt`, folder)).toBe(false);
  expect(isInterfaceFile('file:///D:/segredo.txt', folder)).toBe(false);
  expect(isInterfaceFile('file://servidor/pasta/a.txt', folder)).toBe(false);
});
