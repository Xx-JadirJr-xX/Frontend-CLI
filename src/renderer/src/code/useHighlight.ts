import type { LanguageDescription } from '@codemirror/language';
import { useEffect, useState } from 'react';
import { highlight, type Token } from './highlight';

/** The coloured lines of a piece of code, or null while it is shown plain. */
export function useHighlight(code: string, language: LanguageDescription | null): Token[][] | null {
  const [result, setResult] = useState<{ code: string; lines: Token[][] | null } | null>(null);
  useEffect(() => {
    if (!language) return;
    let current = true;
    // Text that is still arriving changes many times a second. Colour it when it rests.
    const timer = setTimeout(() => {
      highlight(code, language).then(
        (lines) => current && setResult({ code, lines }),
        // Without colours the code is still readable.
        () => {},
      );
    }, 60);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [code, language]);
  return result?.code === code ? result.lines : null;
}
