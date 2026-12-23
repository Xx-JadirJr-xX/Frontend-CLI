import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { transformWithOxc } from 'vite';
import { afterAll, describe, expect, it } from 'vitest';
import { componentName, toReact } from '@tool/shared/svg/react';
import { readSvg } from '@tool/shared/svg/read';

// Inside the project, so that it finds React.
const folder = mkdtempSync(join(__dirname, '.react-'));
afterAll(() => rmSync(folder, { recursive: true, force: true }));

let files = 0;
/** Compiles the component as a project would and draws it. */
async function render(svg: string, props: object, typescript = true): Promise<string> {
  const code = toReact(readSvg(svg).root, { name: 'meu ícone', typescript });
  const result = await transformWithOxc(code, `icon.${typescript ? 'tsx' : 'jsx'}`, { jsx: { runtime: 'automatic' } });
  const file = join(folder, `${(files += 1)}.mjs`);
  writeFileSync(file, result.code);
  const { MeuIcone } = (await import(/* @vite-ignore */ pathToFileURL(file).href)) as { MeuIcone: React.ComponentType<object> };
  return renderToStaticMarkup(createElement(MeuIcone, props));
}

describe('componente React', () => {
  it('desenha o mesmo, com o tamanho e as propriedades pedidas', async () => {
    const svg = '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke-width="2" style="mix-blend-mode:multiply"><path stroke-linecap="round" d="M0 0h4"/><g style="isolation:isolate"><circle cx="1" cy="2" r="3"/></g></svg>';
    for (const typescript of [true, false]) {
      expect(await render(svg, { size: 32, className: 'x' }, typescript)).toBe(
        '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 24 24" fill="none" stroke-width="2" style="mix-blend-mode:multiply" class="x"><path stroke-linecap="round" d="M0 0h4"></path><g style="isolation:isolate"><circle cx="1" cy="2" r="3"></circle></g></svg>',
      );
    }
  });

  it('dois na mesma página não trocam os gradientes', async () => {
    const html = await render('<svg viewBox="0 0 2 2"><linearGradient id="a$`"><stop stop-color="red"/></linearGradient><path id="solto" fill="url(#a$`)" d="M0 0"/><use href="#a$`"/></svg>', {});
    const id = /<linearGradient id="([^"]+)-a\$`"/.exec(html)?.[1];
    expect(id).toBeTruthy();
    expect(html).toContain(`fill="url(#${id}-a$\`)"`);
    expect(html).toContain(`href="#${id}-a$\``);
    expect(html).not.toContain('solto');
  });

  it('o que está escrito no desenho nunca vira código', async () => {
    const text = '{alert(1)} </text> ` ${x} "aspas" \\ &amp;lt;';
    const html = await render(`<svg viewBox="0 0 2 2" aria-label="{x} &amp;quot; &quot;"><title>${text.replace('</text>', '&lt;/text&gt;')}</title><text font-family="'A'"> dois  espaços </text></svg>`, {});
    expect(html).toContain('<title>{alert(1)} &lt;/text&gt; ` ${x} &quot;aspas&quot; \\ &amp;lt;</title>');
    expect(html).toContain('aria-label="{x} &amp;quot; &quot;"');
    expect(html).toContain('> dois  espaços </text>');
  });

  it('tem sempre um nome que React aceita', () => {
    expect(['casa com chaminé', '3 pontos', 'já-Pronto_ok', '日本', ''].map(componentName)).toEqual(['CasaComChamine', 'Icone3Pontos', 'JaProntoOk', 'Icone', 'Icone']);
  });
});
