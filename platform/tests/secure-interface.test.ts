import { expect, it, vi } from 'vitest';
import { isInterfaceFile } from '@platform/main/app/secure-interface';

vi.mock('electron', () => ({ session: {} }));

it('a interface só alcança os próprios arquivos', () => {
  const folder = 'C:\\app\\out\\renderer';
  expect(isInterfaceFile('file:///C:/app/out/renderer/assets/a%20b.js?v=1', folder)).toBe(true);
  expect(isInterfaceFile('file:///C:/app/out/main/index.js', folder)).toBe(false);
  expect(isInterfaceFile('file:///C:/app/out/renderer/../../segredo.txt', folder)).toBe(false);
  expect(isInterfaceFile('file:///D:/segredo.txt', folder)).toBe(false);
  expect(isInterfaceFile('file://servidor/pasta/a.txt', folder)).toBe(false);
});
