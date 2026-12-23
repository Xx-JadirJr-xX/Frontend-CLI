import { describe, expect, it } from 'vitest';
import { colourDiff } from '../src/renderer/src/code/diffTokens';
import { highlight, languageOfFence, languageOfFile } from '../src/renderer/src/code/highlight';
import { parseDiff } from '../src/renderer/src/panel/diff';

describe('código colorido', () => {
  it('reconhece a linguagem pelo nome do arquivo e do bloco', () => {
    expect(languageOfFile('C:\\p\\a.tsx')?.name).toBe('TSX');
    expect(languageOfFile('src/x.py')?.name).toBe('Python');
    expect(languageOfFile('sem-extensao')).toBeNull();
    expect(languageOfFence('ts')?.name).toBe('TypeScript');
    expect(languageOfFence('powershell')?.name).toBe('PowerShell');
    expect(languageOfFence('inventada')).toBeNull();
  });

  it('separa em linhas sem perder nenhum caractere', async () => {
    const code = "const a = 'oi';\n\n// fim\n";
    const lines = (await highlight(code, languageOfFile('a.ts')!))!;
    expect(lines.map((tokens) => tokens.map(({ text }) => text).join('')).join('\n')).toBe(code);
    expect(lines[0]).toContainEqual({ text: 'const', style: 'tok-keyword' });
    expect(lines[0]).toContainEqual({ text: "'oi'", style: 'tok-string' });
    expect(lines[2]).toEqual([{ text: '// fim', style: 'tok-comment' }]);
  });

  it('desiste de textos enormes', async () => {
    expect(await highlight('x'.repeat(200_001), languageOfFile('a.ts')!)).toBeNull();
  });

  it('colore cada lado do diff por conta própria', async () => {
    // Read together, the opened comment on the removed line would swallow the added one.
    const lines = parseDiff('@@ -1,2 +1,2 @@\n-/* aberto\n+const a = 1;\n let b;\n');
    const colours = await colourDiff(lines, languageOfFile('a.ts')!);
    expect(colours[0]).toBeNull();
    expect(colours[1]![0]).toMatchObject({ style: 'tok-comment' });
    expect(colours[2]![0]).toEqual({ text: 'const', style: 'tok-keyword' });
    expect(colours[3]![0]).toEqual({ text: 'let', style: 'tok-keyword' });
    // Nor does a comment opened in one hunk reach the next.
    const apart = await colourDiff(parseDiff('@@ -1 +1 @@\n /* aberto\n@@ -9 +9 @@\n let b;\n'), languageOfFile('a.ts')!);
    expect(apart[3]![0]).toEqual({ text: 'let', style: 'tok-keyword' });
  });
});
