import type { LanguageDescription } from '@codemirror/language';
import { useEffect, useState } from 'react';
import type { DiffLine } from '../panel/diff';
import { highlight, type Token } from './highlight';

/**
 * Colours for the lines of a diff. Each side is read as a text of its own, because a
 * removed line and the one in its place do not make sense one after the other. So is each
 * hunk: what lies between two of them is missing, and may have closed a comment.
 */
export async function colourDiff(lines: DiffLine[], language: LanguageDescription): Promise<(Token[] | null)[]> {
  const side = async (skip: DiffLine['kind']) => {
    const hunks: number[][] = [[]];
    lines.forEach(({ kind }, index) => {
      if (kind === 'hunk') hunks.push([]);
      else if (kind !== skip) hunks.at(-1)!.push(index);
    });
    const result = new Map<number, Token[] | null>();
    for (const indexes of hunks.filter(({ length }) => length > 0)) {
      const coloured = await highlight(indexes.map((index) => lines[index]!.text).join('\n'), language);
      indexes.forEach((index, position) => result.set(index, coloured?.[position] ?? null));
    }
    return result;
  };
  const [after, before] = await Promise.all([side('del'), side('add')]);
  return lines.map(({ kind }, index) => (kind === 'hunk' ? null : ((kind === 'del' ? before : after).get(index) ?? null)));
}

export function useDiffColours(lines: DiffLine[] | null, language: LanguageDescription | null): (Token[] | null)[] {
  const [colours, setColours] = useState<{ lines: DiffLine[]; tokens: (Token[] | null)[] } | null>(null);
  useEffect(() => {
    if (!lines || !language) return;
    let current = true;
    colourDiff(lines, language).then(
      (tokens) => current && setColours({ lines, tokens }),
      () => {},
    );
    return () => {
      current = false;
    };
  }, [lines, language]);
  return colours?.lines === lines ? colours.tokens : [];
}
