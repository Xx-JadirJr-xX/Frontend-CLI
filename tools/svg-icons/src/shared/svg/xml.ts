/** Why a drawing could not be read, and where in the text. */
export class SvgError extends Error {
  constructor(
    message: string,
    readonly at = 0,
  ) {
    super(message);
    this.name = 'SvgError';
  }
}

/** An element as it was written, before anything is known to be safe. */
export interface RawElement {
  name: string;
  /** Resolved from the prefix. null when nothing was declared. */
  namespace: string | null;
  attributes: { name: string; value: string }[];
  children: (RawElement | string)[];
  at: number;
}

export const MAX_LENGTH = 1_000_000;
const MAX_ELEMENTS = 20_000;
const MAX_DEPTH = 100;

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const NAME = /[A-Za-z_][\w.\-\u00b7-\uffff]*(?::[A-Za-z_][\w.\-\u00b7-\uffff]*)?/y;
const SPACE = /\s*/y;

/** What XML does not allow anywhere, not even escaped. */
export const FORBIDDEN = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g;

/**
 * Reads XML into a tree. Small on purpose: no external entities, no DTD, nothing is fetched. It is as
 * strict as a browser about the form, so what it accepts means the same thing in both.
 */
export function parseXml(text: string): RawElement {
  if (text.length > MAX_LENGTH) throw new SvgError('O desenho passa de 1 MB, o limite daqui.');
  let at = text.charCodeAt(0) === 0xfeff ? 1 : 0;
  let root: RawElement | null = null;
  let elements = 0;
  /** Some programs declare shortcuts at the top of the file. They are only used in what is dropped anyway. */
  let declared = false;
  const open: { element: RawElement; tag: string; prefixes: Map<string, string> }[] = [];

  const fail = (message: string, where = at): never => {
    throw new SvgError(message, where);
  };
  const match = (pattern: RegExp): string => {
    pattern.lastIndex = at;
    const found = pattern.exec(text)?.[0] ?? '';
    at += found.length;
    return found;
  };
  const skipPast = (end: string, what: string) => {
    const found = text.indexOf(end, at);
    if (found < 0) fail(`Falta fechar ${what}.`);
    at = found + end.length;
  };
  const decode = (value: string, start: number): string =>
    value.replace(/&([^;&\s<]*;?)/g, (_, entity: string, offset: number) => {
      const name = entity.endsWith(';') ? entity.slice(0, -1) : '';
      const number = /^#(?:x([0-9a-f]+)|(\d+))$/i.exec(name);
      if (number) {
        const code = number[1] ? parseInt(number[1], 16) : Number(number[2]);
        return code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff) ? String.fromCodePoint(code) : '';
      }
      if (Object.hasOwn(ENTITIES, name)) return ENTITIES[name]!;
      if (name && declared) return '';
      return fail('O sinal & precisa ser escrito como &amp;.', start + offset);
    });
  const addText = (value: string) => {
    const parent = open.at(-1)?.element;
    if (parent) parent.children.push(value);
    else if (value.trim()) fail(root ? 'Há texto depois do fim do desenho.' : 'O texto não começa com um desenho SVG.');
  };

  while (at < text.length) {
    if (text[at] !== '<') {
      const end = text.indexOf('<', at);
      const piece = text.slice(at, end < 0 ? text.length : end);
      addText(open.length ? decode(piece, at) : piece);
      at += piece.length;
    } else if (text.startsWith('<!--', at)) skipPast('-->', 'um comentário');
    else if (text.startsWith('<?', at)) skipPast('?>', 'uma instrução');
    else if (text.startsWith('<![CDATA[', at)) {
      const start = at + 9;
      skipPast(']]>', 'um trecho CDATA');
      addText(text.slice(start, at - 3));
    } else if (/^<!doctype/i.test(text.slice(at, at + 9))) {
      if (root) fail('O DOCTYPE está fora do lugar.');
      const doctype = /<!doctype(?:[^[>"']|"[^"]*"|'[^']*')*(\[(?:[^\]"']|"[^"]*"|'[^']*')*\]\s*)?>/iy;
      doctype.lastIndex = at;
      const found = doctype.exec(text) ?? fail('Falta fechar o DOCTYPE.');
      declared = found[1] !== undefined;
      at += found[0].length;
    } else if (text.startsWith('</', at)) {
      const start = at;
      at += 2;
      const tag = match(NAME);
      match(SPACE);
      if (text[at] !== '>') fail('Falta o > que fecha esta marca.', start);
      at += 1;
      const last = open.pop();
      if (!last) return fail(`</${tag}> fecha uma marca que não foi aberta.`, start);
      if (last.tag !== tag) fail(`Aqui deveria fechar <${last.tag}>, mas está </${tag}>.`, start);
    } else {
      const start = at;
      at += 1;
      const tag = match(NAME);
      if (!tag) fail('O sinal < precisa ser escrito como &lt;.', start);
      if (root && !open.length) fail('Só pode haver um desenho.', start);
      if ((elements += 1) > MAX_ELEMENTS) fail('O desenho tem elementos demais.', start);
      if (open.length >= MAX_DEPTH) fail('O desenho tem níveis demais.', start);
      const attributes: RawElement['attributes'] = [];
      const seen = new Set<string>();
      let closed = false;
      for (;;) {
        const space = match(SPACE);
        if (text.startsWith('/>', at)) {
          at += 2;
          closed = true;
          break;
        }
        if (text[at] === '>') {
          at += 1;
          break;
        }
        const from = at;
        const name = match(NAME);
        if (!name || !space) fail(at >= text.length ? `Falta fechar <${tag}>.` : `Há algo errado nos atributos de <${tag}>.`, from);
        if (seen.has(name)) fail(`O atributo ${name} está repetido.`, from);
        seen.add(name);
        match(SPACE);
        if (text[at] !== '=') fail(`Falta o valor de ${name}.`, from);
        at += 1;
        match(SPACE);
        const quote = text[at]!;
        if (quote !== '"' && quote !== "'") fail(`O valor de ${name} precisa estar entre aspas.`, from);
        const end = text.indexOf(quote, at + 1);
        if (end < 0) fail(`Falta fechar as aspas de ${name}.`, from);
        const value = text.slice(at + 1, end);
        if (value.includes('<')) fail(`Falta fechar as aspas de ${name}.`, from);
        attributes.push({ name, value: decode(value, at + 1) });
        at = end + 1;
      }
      let prefixes = open.at(-1)?.prefixes ?? new Map<string, string>();
      const declarations = attributes.filter(({ name }) => name === 'xmlns' || name.startsWith('xmlns:'));
      if (declarations.length) prefixes = new Map([...prefixes, ...declarations.map(({ name, value }) => [name.slice(6), value] as const)]);
      const [prefix, local] = tag.includes(':') ? (tag.split(':') as [string, string]) : ['', tag];
      const element: RawElement = { name: local, namespace: prefixes.get(prefix) ?? (prefix ? `?${prefix}` : null), attributes, children: [], at: start };
      open.at(-1)?.element.children.push(element);
      root ??= element;
      if (!closed) open.push({ element, tag, prefixes });
    }
  }
  const unclosed = open.at(-1);
  if (unclosed) fail(`Falta fechar <${unclosed.tag}>.`, unclosed.element.at);
  return root ?? fail('Não há um desenho SVG aqui.', 0);
}
