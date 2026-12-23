/** The part of CSS that drawing programs use: rules by element, class and id. */
export interface Rule {
  tag: string | null;
  ids: string[];
  classes: string[];
  declarations: Declaration[];
  /** How specific the selector is. The most specific wins. */
  weight: number;
}

export interface Declaration {
  name: string;
  value: string;
  important: boolean;
}

/** Pieces of a list split at `separator`, but not inside parentheses or quotes. */
function split(text: string, separator: string): string[] {
  const pieces: string[] = [''];
  let depth = 0;
  let quote = '';
  for (const char of text) {
    if (quote) quote = char === quote ? '' : quote;
    else if (char === '"' || char === "'") quote = char;
    else if (char === '(') depth += 1;
    else if (char === ')') depth = Math.max(0, depth - 1);
    if (char === separator && !depth && !quote) pieces.push('');
    else pieces[pieces.length - 1] += char;
  }
  return pieces;
}

export function parseDeclarations(text: string): Declaration[] {
  return split(text.replace(/\/\*[\s\S]*?(?:\*\/|$)/g, ''), ';').flatMap((piece) => {
    const found = /^\s*(-?[a-z][\w-]*)\s*:\s*([\s\S]*?)\s*(!\s*important\s*)?$/i.exec(piece);
    return found?.[2] ? [{ name: found[1]!.toLowerCase(), value: found[2], important: Boolean(found[3]) }] : [];
  });
}

const SIMPLE = /^(\*|[a-z][\w-]*)?((?:[.#]-?[a-z_][\w-]*)*)$/i;

/** `skipped` counts what is beyond this: selectors with spaces or states, and everything that begins with `@`. */
export function parseStyleSheet(source: string): { rules: Rule[]; skipped: number } {
  const text = source.replace(/\/\*[\s\S]*?(?:\*\/|$)/g, '').replace(/<!--|-->/g, '');
  const rules: Rule[] = [];
  let skipped = 0;
  let at = 0;
  while (at < text.length) {
    const open = text.indexOf('{', at);
    const end = text.indexOf(';', at);
    const head = text.slice(at, open < 0 ? undefined : open).trim();
    if (head.startsWith('@')) {
      skipped += 1;
      if (end >= 0 && (open < 0 || end < open)) {
        at = end + 1;
        continue;
      }
    }
    if (open < 0) break;
    // The end of the block, counting those inside it.
    let depth = 1;
    let close = open + 1;
    for (; close < text.length && depth; close += 1) depth += text[close] === '{' ? 1 : text[close] === '}' ? -1 : 0;
    const body = text.slice(open + 1, depth ? close : close - 1);
    at = close;
    if (head.startsWith('@')) continue;
    const declarations = parseDeclarations(body);
    for (const selector of split(head, ',').map((piece) => piece.trim())) {
      const found = SIMPLE.exec(selector);
      if (!found || !selector || body.includes('{')) {
        skipped += 1;
        continue;
      }
      const names = found[2]!.match(/[.#][^.#]+/g) ?? [];
      const ids = names.filter((name) => name[0] === '#').map((name) => name.slice(1));
      const classes = names.filter((name) => name[0] === '.').map((name) => name.slice(1));
      const tag = found[1] && found[1] !== '*' ? found[1] : null;
      rules.push({ tag, ids, classes, declarations, weight: ids.length * 10_000 + classes.length * 100 + (tag ? 1 : 0) });
    }
  }
  return { rules, skipped };
}

export function matches(rule: Rule, element: { name: string; id: string | undefined; classes: Set<string> }): boolean {
  return (rule.tag === null || rule.tag === element.name) && rule.ids.every((id) => id === element.id) && rule.classes.every((name) => element.classes.has(name));
}
