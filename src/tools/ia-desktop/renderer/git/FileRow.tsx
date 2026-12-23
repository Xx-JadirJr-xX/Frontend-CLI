import { ChevronRight } from 'lucide-react';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import type { CommitFile } from '@tools/ia-desktop/shared/git';
import { Tokens } from '@platform/renderer/code/Code';
import { useDiffColours } from '@platform/renderer/code/diffTokens';
import { languageOfFile } from '@platform/renderer/code/highlight';
import { parseDiff, type DiffLine } from '@platform/renderer/code/diff';
import { errorText } from '@platform/renderer/ui/format';

const KIND = { add: 'novo', update: '', delete: 'excluído', rename: 'renomeado', conflict: 'conflito' };

interface Props {
  file: CommitFile;
  /** Has to change when the content does, to read it again. */
  load: () => Promise<string>;
  children?: ReactNode;
}

/** One changed file. Its diff is read only when the user opens it. */
export function FileRow({ file, load, children }: Props) {
  const [open, setOpen] = useState(false);
  return (
    <li>
      <div className="git-file">
        {children}
        <button className="change" aria-expanded={open} onClick={() => setOpen(!open)}>
          <ChevronRight size={14} aria-hidden />
          <code title={file.from ? `${file.from} → ${file.path}` : file.path}>{file.path}</code>
          {KIND[file.kind] && <span className="muted">{KIND[file.kind]}</span>}
          {file.added === null ? (
            <span className="muted">binário</span>
          ) : (
            <span className="diff-stat">
              {file.added > 0 && <span className="added">+{file.added}</span>}
              {(file.removed ?? 0) > 0 && <span className="removed">−{file.removed}</span>}
            </span>
          )}
        </button>
      </div>
      {open && <FileDiff load={load} path={file.path} />}
    </li>
  );
}

function FileDiff({ load, path }: { load: () => Promise<string>; path: string }) {
  const [lines, setLines] = useState<DiffLine[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let current = true;
    load().then(
      (diff) => current && (setLines(parseDiff(diff)), setError(null)),
      (reason: unknown) => current && setError(errorText(reason)),
    );
    return () => {
      current = false;
    };
  }, [load]);
  const language = useMemo(() => languageOfFile(path), [path]);
  const colours = useDiffColours(lines, language);
  if (error) return <p className="error panel-note">{error}</p>;
  if (!lines) return null;
  if (lines.length === 0) return <p className="panel-note">Sem linhas para mostrar.</p>;
  return (
    <div className="review" tabIndex={0}>
      {lines.map((line, index) =>
        line.kind === 'hunk' ? (
          (index > 0 || line.text) && (
            <div key={index} className="review-hunk">
              {line.text || '⋯'}
            </div>
          )
        ) : (
          <div key={index} className="review-line" data-line={line.kind}>
            <span className="line-number">{line.number}</span>
            <code>{colours[index] ? <Tokens tokens={colours[index]} /> : line.text || ' '}</code>
          </div>
        ),
      )}
    </div>
  );
}
