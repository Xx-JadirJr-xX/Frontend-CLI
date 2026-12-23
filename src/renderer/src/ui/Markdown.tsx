import { memo } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { CodeBlock } from '../code/Code';

/** Raw HTML from the models is never rendered. Links open in the user's browser. */
export const Markdown = memo(function Markdown({ text }: { text: string }) {
  return (
    <div className="markdown">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          a: ({ href, children }) => (
            <a href={href} target="_blank" rel="noreferrer">
              {children}
            </a>
          ),
          // A block arrives as `pre` around `code`. Only the text and the language matter.
          pre: ({ node }) => {
            const code = node?.children[0];
            if (code?.type !== 'element') return null;
            const names = code.properties.className;
            const name = Array.isArray(names) ? String(names[0] ?? '').replace('language-', '') : '';
            const text = code.children.map((child) => (child.type === 'text' ? child.value : '')).join('');
            return <CodeBlock code={text.replace(/\n$/, '')} name={name || null} />;
          },
          // Loading a remote image would tell its server that the conversation was opened.
          img: ({ alt, src }) => <span>{alt || String(src ?? '')}</span>,
        }}
      >
        {text}
      </ReactMarkdown>
    </div>
  );
});
