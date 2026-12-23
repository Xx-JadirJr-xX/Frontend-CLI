import { LanguageDescription } from '@codemirror/language';
import { languages } from '@codemirror/language-data';
import { highlightCode, tagHighlighter, tags as t } from '@lezer/highlight';

export interface Token {
  text: string;
  /** Class that gives it a colour, or an empty string. */
  style: string;
}

/** The few groups worth a colour of their own. The editor uses the same classes. */
export const highlighter = tagHighlighter([
  { tag: [t.comment, t.meta], class: 'tok-comment' },
  { tag: [t.keyword, t.operatorKeyword, t.modifier, t.controlKeyword], class: 'tok-keyword' },
  { tag: [t.string, t.special(t.string), t.regexp, t.attributeValue], class: 'tok-string' },
  { tag: [t.number, t.bool, t.null, t.atom, t.unit], class: 'tok-number' },
  { tag: [t.function(t.variableName), t.function(t.propertyName), t.function(t.definition(t.variableName)), t.macroName], class: 'tok-function' },
  { tag: [t.typeName, t.className, t.namespace, t.tagName, t.heading], class: 'tok-type' },
  { tag: [t.propertyName, t.attributeName, t.labelName], class: 'tok-property' },
  { tag: [t.invalid, t.deleted], class: 'tok-invalid' },
  { tag: t.link, class: 'tok-string' },
]);

/** Past this the page would stop responding for the sake of colours. */
const MAX_LENGTH = 200_000;

export const languageOfFile = (path: string): LanguageDescription | null =>
  LanguageDescription.matchFilename(languages, path.split(/[\\/]/).at(-1) ?? path);

export const languageOfFence = (name: string): LanguageDescription | null => LanguageDescription.matchLanguageName(languages, name, true);

/** Splits code into lines of coloured pieces. Loads the language the first time it is needed. */
export async function highlight(code: string, language: LanguageDescription): Promise<Token[][] | null> {
  if (code.length > MAX_LENGTH) return null;
  const { language: parser } = await language.load();
  const lines: Token[][] = [[]];
  highlightCode(
    code,
    parser.parser.parse(code),
    highlighter,
    (text, style) => lines.at(-1)!.push({ text, style }),
    () => lines.push([]),
  );
  return lines;
}
