import { memo } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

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
          // Loading a remote image would tell its server that the conversation was opened.
          img: ({ alt, src }) => <span>{alt || String(src ?? '')}</span>,
        }}
      >
        {text}
      </ReactMarkdown>
    </div>
  );
});
