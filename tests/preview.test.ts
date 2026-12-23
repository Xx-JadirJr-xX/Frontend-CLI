import { describe, expect, it } from 'vitest';
import { vi } from 'vitest';
import { isInterfaceFile } from '../src/main/preview';
import { findLocalUrls, toUrl } from '@shared/preview';
import { lineWatcher } from '../src/renderer/src/panel/previews';

vi.mock('electron', () => ({ app: {}, session: {}, shell: {} }));

describe('prévia do site', () => {
  it('a interface só alcança os próprios arquivos', () => {
    const folder = 'C:\\app\\out\\renderer';
    expect(isInterfaceFile('file:///C:/app/out/renderer/assets/a%20b.js?v=1', folder)).toBe(true);
    expect(isInterfaceFile('file:///C:/app/out/main/index.js', folder)).toBe(false);
    expect(isInterfaceFile('file:///C:/app/out/renderer/../../segredo.txt', folder)).toBe(false);
    expect(isInterfaceFile('file:///D:/segredo.txt', folder)).toBe(false);
    expect(isInterfaceFile('file://servidor/pasta/a.txt', folder)).toBe(false);
  });

  it('encontra o endereço do servidor no meio das cores do terminal', () => {
    expect(findLocalUrls('  \u001b[32m➜\u001b[39m  Local:   \u001b[36mhttp://localhost:\u001b[1m5173\u001b[22m/\u001b[39m')).toEqual(['http://localhost:5173']);
    expect(findLocalUrls('Listening on http://0.0.0.0:8000. Docs em https://exemplo.com')).toEqual(['http://localhost:8000']);
    // Another site whose name only begins the same way.
    expect(findLocalUrls('https://localhost.exemplo.com/docs')).toEqual([]);
    expect(findLocalUrls('nada aqui')).toEqual([]);
  });

  it('junta um endereço que chegou em dois pedaços', () => {
    const seen: string[] = [];
    const watch = lineWatcher((lines) => seen.push(...findLocalUrls(lines)));
    ['abrindo http://localhost:', '5173/', ' pronto\r\n', 'fim'].forEach(watch);
    expect(seen).toEqual(['http://localhost:5173']);
  });

  it('entende endereços incompletos e recusa os que não são da web', () => {
    expect(toUrl('3000')).toBe('http://localhost:3000/');
    expect(toUrl('localhost:3000/a')).toBe('http://localhost:3000/a');
    expect(toUrl('exemplo.com')).toBe('https://exemplo.com/');
    for (const typed of ['file:///C:/Windows', 'javascript:alert(1)', '', 'a b']) expect(toUrl(typed), typed).toBeNull();
  });
});
