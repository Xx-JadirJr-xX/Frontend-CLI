import type { LanguageDescription } from '@codemirror/language';
import { memo, useMemo } from 'react';
import { CopyButton } from '../ui/CopyButton';
import { languageOfFence, type Token } from './highlight';
import { useHighlight } from './useHighlight';

export function Tokens({ tokens }: { tokens: Token[] }) {
  return tokens.map(({ text, style }, index) =>
    style ? (
      <span key={index} className={style}>
        {text}
      </span>
    ) : (
      text
    ),
  );
}

/** Code with colours, plain until they are ready. */
export const Code = memo(function Code({ code, language }: { code: string; language: LanguageDescription | null }) {
  const lines = useHighlight(code, language);
  if (!lines) return <code>{code}</code>;
  return (
    <code>
      {lines.map((tokens, index) => (
        <span key={index}>
          {index > 0 && '\n'}
          <Tokens tokens={tokens} />
        </span>
      ))}
    </code>
  );
});

/** A block of code in a message. */
export function CodeBlock({ code, name }: { code: string; name: string | null }) {
  const language = useMemo(() => (name ? languageOfFence(name) : null), [name]);
  return (
    <div className="code-block">
      <div className="code-block-head">
        <span>{language?.name ?? name ?? 'texto'}</span>
        <CopyButton text={code} label="Copiar código" />
      </div>
      <pre tabIndex={0}>
        <Code code={code} language={language} />
      </pre>
    </div>
  );
}
