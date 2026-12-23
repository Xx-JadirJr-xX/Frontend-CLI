import { describe, expect, it } from 'vitest';
import { describeRemoved, readSvg } from '@tool/shared/svg/read';
import { toDrawing, writeSvg } from '@tool/shared/svg/write';
import { SvgError } from '@tool/shared/svg/xml';

const svg = (inside: string, attributes = '') => `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 24 24" ${attributes}>${inside}</svg>`;
const clean = (inside: string, attributes = '') => {
  const { root, removed } = readSvg(svg(inside, attributes));
  return { text: writeSvg(root), removed };
};
const body = (inside: string) =>
  clean(inside)
    .text.replace(/^<svg[^>]*>\n?|\n?<\/svg>\n$/g, '')
    .trim();

describe('o que um desenho não pode trazer', () => {
  it('tira scripts, onde quer que estejam', () => {
    const { text, removed } = clean('<script>alert(1)</script><g><script href="https://mau.example/x.js"/><path d="M0 0"/></g><defs><script type="text/ecmascript"><![CDATA[alert(2)]]></script></defs>');
    expect(text).not.toMatch(/script|alert/i);
    expect(text).toContain('<path d="M0 0"/>');
    expect(removed).toEqual({ script: 3 });
  });

  it('tira um script com outro prefixo ou de outra linguagem', () => {
    expect(body('<x:script xmlns:x="http://www.w3.org/2000/svg">alert(1)</x:script>')).toBe('');
    expect(body('<h:script xmlns:h="http://www.w3.org/1999/xhtml">alert(1)</h:script>')).toBe('');
    expect(body('<SCRIPT>alert(1)</SCRIPT>')).toBe('');
    expect(body('<handler xmlns:ev="http://www.w3.org/2001/xml-events" ev:event="load">alert(1)</handler>')).toBe('');
  });

  it('tira os atributos de eventos', () => {
    const { text, removed } = clean('<rect width="4" height="4" onclick="alert(1)" ONLOAD="alert(2)" onbegin="x"/>', 'onload="alert(3)"');
    expect(text).not.toMatch(/on\w+=|alert/i);
    expect(removed).toEqual({ event: 4 });
  });

  it('tira o HTML de foreignObject', () => {
    const { text, removed } = clean('<foreignObject width="9" height="9"><body xmlns="http://www.w3.org/1999/xhtml"><img src="x" onerror="alert(1)"/><iframe src="https://mau.example"/></body></foreignObject>');
    expect(text).not.toMatch(/foreignObject|img|iframe|onerror/i);
    expect(removed).toEqual({ html: 1 });
  });

  it('tira endereços javascript:, mesmo disfarçados, e mantém o que o link envolvia', () => {
    for (const address of ['javascript:alert(1)', ' JaVaScRiPt:alert(1)', 'java&#10;script:alert(1)', '&#106;avascript:alert(1)', 'data:text/html,&lt;b>']) {
      expect(body(`<a href="${address}" xlink:href="${address}"><path d="M1 1"/></a>`)).toBe('<path d="M1 1"/>');
      expect(clean(`<use href="${address}"/>`).text).not.toMatch(/script|data:/i);
      expect(clean(`<use xlink:href="${address}"/>`).text).not.toMatch(/script|data:/i);
    }
  });

  it('tira tudo o que busca algo fora do desenho', () => {
    const outside = `
      <image href="https://mau.example/a.png" width="2" height="2"/>
      <image xlink:href="//mau.example/a.png"/>
      <image href="file:///C:/segredo.png"/>
      <image href="data:image/svg+xml;base64,PHN2Zy8+"/>
      <use href="https://mau.example/a.svg#x"/>
      <use xlink:href="outro.svg#x"/>
      <filter id="f"><feImage href="https://mau.example/b.png"/></filter>
      <rect fill="url(https://mau.example/c.svg#g)" filter="url('//mau.example/d#f')" mask="URL(mau.svg#m)"/>
      <rect style="fill:url(https://mau.example/e#g);background:url(https://mau.example/f.png)"/>
      <rect fill="u\\72l(https://mau.example/g)" style="stroke:u\\72 l(https://mau.example/h)"/>
      <rect fill="image-set('https://mau.example/i' 1x)" cursor="url(https://mau.example/j)"/>
      <style>@import url(https://mau.example/k.css); @font-face{font-family:x;src:url(https://mau.example/l)} rect{fill:url(https://mau.example/m#a)}</style>`;
    const { text, removed } = clean(outside);
    expect(text).not.toMatch(/mau|segredo|url|import|font-face|data:/i);
    expect(removed.external).toBeGreaterThan(9);
  });

  it('tira animações, que trocariam um endereço depois da conferência', () => {
    const { text, removed } = clean('<use href="#a"><set attributeName="href" to="https://mau.example"/><animate attributeName="href" values="javascript:alert(1)"/></use>');
    expect(text).not.toMatch(/set|animate|javascript/);
    expect(removed).toEqual({ animation: 2 });
  });

  it('não deixa o texto virar marca', () => {
    const { text } = clean('<text>&lt;script&gt;alert(1)&lt;/script&gt;</text><title><![CDATA[</title><script>alert(1)</script>]]></title><g aria-label="&quot; onload=&quot;alert(1)"/>');
    expect(text).not.toMatch(/<script|" onload="/);
    // Reading it again finds the same, so nothing changes on the way to the browser.
    expect(writeSvg(readSvg(text).root)).toBe(text);
  });

  it('não expande entidades declaradas no arquivo', () => {
    const { root } = readSvg('<!DOCTYPE svg [<!ENTITY a "aaaaaaaaaa"><!ENTITY b "&a;&a;&a;"><!ENTITY fora SYSTEM "file:///c:/segredo">]><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"><text>&b;&fora;</text></svg>');
    expect(writeSvg(root)).toContain('<text></text>');
    expect(writeSvg(root)).not.toMatch(/aaa|segredo/);
  });
});

describe('o que travaria a página', () => {
  it('recusa partes repetidas em cadeia', () => {
    const levels = Array.from({ length: 12 }, (_, level) => `<g id="n${level}">${level ? `<use href="#n${level - 1}"/>`.repeat(10) : '<path d="M0 0"/>'}</g>`).join('');
    expect(() => readSvg(svg(`<defs>${levels}</defs><use href="#n11"/>`))).toThrow('repete partes demais');
  });

  it('recusa o que repete a si mesmo', () => {
    expect(() => readSvg(svg('<g id="a"><use href="#b"/></g><g id="b"><use href="#a"/></g>'))).toThrow('sem fim');
    expect(() => readSvg(svg('<pattern id="p"><rect fill="url(#p)"/></pattern>'))).toThrow('sem fim');
  });

  it('recusa filas, níveis, elementos e textos grandes demais, sem estourar', () => {
    expect(() => readSvg(svg(Array.from({ length: 9000 }, (_, i) => `<linearGradient id="g${i}" href="#g${i + 1}"/>`).join('')))).toThrow(SvgError);
    expect(() => readSvg(svg(`${'<g>'.repeat(150)}${'</g>'.repeat(150)}`))).toThrow('níveis demais');
    expect(() => readSvg(svg('<g/>'.repeat(20_001)))).toThrow('elementos demais');
    expect(() => readSvg(svg(' '.repeat(1_000_001)))).toThrow('1 MB');
  });
});

it('recusa o que passaria do limite depois de formatado, e não abriria mais', () => {
  // Each one takes 200 letters from one rule.
  const many = svg(`<style>g{font-family:${'a'.repeat(200)}}</style>${'<g/>'.repeat(9000)}`);
  expect(many.length).toBeLessThan(1_000_000);
  expect(() => toDrawing(many)).toThrow('depois de formatado');
  const { svg: small } = toDrawing(svg('<g><g><path d="M0  0"/></g></g>'));
  expect(toDrawing(small).svg).toBe(small);
});

describe('o que continua como era', () => {
  it('formas, gradientes, máscaras, filtros e partes repetidas', () => {
    const inside = `<defs>
    <linearGradient id="g" gradientTransform="rotate(45)">
      <stop offset="0" stop-color="#f00"/>
    </linearGradient>
    <filter id="f">
      <feGaussianBlur in="SourceGraphic" stdDeviation="2"/>
    </filter>
    <mask id="m">
      <rect width="9" height="9" fill="white"/>
    </mask>
  </defs>
  <g id="x" transform="translate(1 2) scale(.5)" mask="url(#m)">
    <path d="M0 0h4" fill="url(#g)" filter="url(#f)" stroke="rgb(0 0 0 / 50%)"/>
  </g>
  <use href="#x"/>`;
    expect(body(inside)).toBe(inside);
    expect(clean(inside).removed).toEqual({});
  });

  it('imagens embutidas feitas de pixels', () => {
    expect(body('<image href="data:image/png;base64,iVBO Rw0=" width="2" height="2"/>')).toBe('<image href="data:image/png;base64,iVBORw0=" width="2" height="2"/>');
  });

  it('o texto, com os espaços dele', () => {
    expect(body('<text x="1">Olá <tspan>mundo</tspan> &amp; cia</text>')).toBe('<text x="1">Olá <tspan>mundo</tspan> &amp; cia</text>');
    expect(body('<text><tspan>a</tspan><tspan>b</tspan></text>')).toBe('<text><tspan>a</tspan><tspan>b</tspan></text>');
  });

  it('arquivos do Illustrator: classes, entidades, switch e o que é só do programa', () => {
    const file = `\ufeff<?xml version="1.0" encoding="utf-8"?>
<!-- Generator -->
<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd" [
  <!ENTITY ns_svg "http://www.w3.org/2000/svg">
]>
<svg version="1.1" xmlns="http://www.w3.org/2000/svg" xmlns:i="http://ns.adobe.com/AdobeIllustrator/10.0/" x="0px" y="0px" width="24px" height="24px" viewBox="0 0 24 24" xml:space="preserve">
<style type="text/css">
  .st0{fill:#FF0000;stroke:none;}
  .st1, path.st2 { fill : none; stroke:#00f; stroke-width:2px !important; }
  g .fundo { fill: green }
</style>
<switch><foreignObject requiredExtensions="x" width="1" height="1"/><g i:extraneous="self"><path class="st0" fill="#000" d="M0 0"/><path class="st2" style="stroke-width:5" d="M1 1"/></g></switch>
<i:pgf>AAAA</i:pgf></svg>`;
    const { root, removed } = readSvg(file);
    const text = writeSvg(root);
    expect(text).toContain('<path fill="#FF0000" d="M0 0" stroke="none"/>');
    expect(text).toContain('<path d="M1 1" fill="none" stroke="#00f" stroke-width="2"/>');
    expect(text).not.toMatch(/style|class|switch|pgf|adobe/i);
    expect(removed).toEqual({ html: 1, rule: 1 });
  });

  it('transform em CSS, quando dá para dizer o mesmo no atributo', () => {
    expect(body('<g style="transform:translate(10px, 5px) rotate(45deg);mix-blend-mode:multiply"/>')).toBe('<g transform="translate(10, 5) rotate(45)" style="mix-blend-mode:multiply"/>');
    expect(clean('<g style="transform:translate(50%)"/>').removed).toEqual({ rule: 1 });
  });

  it('tamanho e lugar ditos em CSS', () => {
    expect(body('<style>.a{width:12px;height:50%;rx:2} #c{r:3;cx:1.5px}</style><rect class="a" width="1"/><circle id="c"/>')).toBe('<rect width="12" height="50%" rx="2"/>\n  <circle id="c" r="3" cx="1.5"/>');
    expect(clean('<path style="d:path(\'M0 0\');width:calc(1px + 2px)"/>').removed).toEqual({ rule: 2 });
    expect(clean('<path style="animation:gira 2s"/>').removed).toEqual({ animation: 1 });
  });

  it('cria o viewBox a partir do tamanho', () => {
    expect(readSvg('<svg width="1in" height="48"/>').root.attributes.viewBox).toBe('0 0 96 48');
    expect(() => readSvg('<svg width="100%" height="100%"/>')).toThrow('viewBox');
    expect(() => readSvg('<svg viewBox="0 0 0 24"/>')).toThrow('viewBox');
  });
});

describe('erros no código', () => {
  const at = (text: string) => {
    try {
      readSvg(text);
    } catch (error) {
      if (error instanceof SvgError) return { message: error.message, rest: text.slice(error.at, error.at + 8) };
      throw error;
    }
    return null;
  };
  it('dizem o que está errado e onde', () => {
    expect(at('<svg viewBox="0 0 1 1"><g><path></g></svg>')).toEqual({ message: 'Aqui deveria fechar <path>, mas está </g>.', rest: '</g></sv' });
    expect(at('<svg viewBox="0 0 1 1"><g></svg>')).toMatchObject({ message: 'Aqui deveria fechar <g>, mas está </svg>.' });
    expect(at('<svg viewBox="0 0 1 1"><g/>')).toMatchObject({ message: 'Falta fechar <svg>.', rest: '<svg vie' });
    expect(at('<svg viewBox="0 0 1 1"><g fill=red/></svg>')).toEqual({ message: 'O valor de fill precisa estar entre aspas.', rest: 'fill=red' });
    expect(at('<svg viewBox="0 0 1 1"><g fill="red/></svg>')).toMatchObject({ message: 'Falta fechar as aspas de fill.' });
    expect(at('<svg viewBox="0 0 1 1"><g a="1" a="2"/></svg>')).toMatchObject({ message: 'O atributo a está repetido.' });
    expect(at('<svg viewBox="0 0 1 1"><text>a & b</text></svg>')).toEqual({ message: 'O sinal & precisa ser escrito como &amp;.', rest: '& b</tex' });
    expect(at('<html/>')).toMatchObject({ message: 'A primeira marca precisa ser <svg>.' });
    expect(at('um texto')).toMatchObject({ message: 'O texto não começa com um desenho SVG.' });
    expect(at('')).toMatchObject({ message: 'Não há um desenho SVG aqui.' });
    expect(at('<svg viewBox="0 0 1 1"/><svg/>')).toMatchObject({ message: 'Só pode haver um desenho.' });
  });
});

it('conta em palavras o que foi tirado', () => {
  expect(describeRemoved({ script: 2, external: 1 })).toBe('2 scripts e 1 endereço de fora');
  expect(describeRemoved({})).toBeNull();
});
