import { memo, useMemo } from 'react';
import { Tokens } from '../code/Code';
import { useDiffColours } from '../code/diffTokens';
import { languageOfFile } from '../code/highlight';
import type { DiffLine } from '../code/diff';
import type { FileChange } from '@platform/shared/session';
import { countLines, shortPath } from './format';

const KIND = { add: 'novo', update: '', delete: 'excluído' };

export function DiffStat({ diff }: { diff: string }) {
  const { added, removed } = countLines(diff);
  return (
    <span className="diff-stat">
      {added > 0 && <span className="added">+{added}</span>}
      {removed > 0 && <span className="removed">−{removed}</span>}
    </span>
  );
}

/** Shows the marks as they are, because an edit about to happen has no line numbers yet. */
export const DiffLines = memo(function DiffLines({ diff, path }: { diff: string; path: string }) {
  const lines = useMemo(() => looseLines(diff), [diff]);
  const language = useMemo(() => languageOfFile(path), [path]);
  const colours = useDiffColours(lines, language);
  return (
    <pre className="diff">
      {diff.split('\n').map((line, index) => {
        // A bare marker separates edits whose position is unknown.
        if (line === '@@') return index > 0 && <hr key={index} />;
        const kind = line.startsWith('@@') ? 'hunk' : line.startsWith('+') ? 'add' : line.startsWith('-') ? 'del' : undefined;
        return (
          <span key={index} data-line={kind}>
            {colours[index] && kind !== 'hunk' ? (
              <>
                {kind ? line[0] : ' '}
                <Tokens tokens={colours[index]} />
              </>
            ) : (
              line || ' '
            )}
            {'\n'}
          </span>
        );
      })}
    </pre>
  );
});

/** One entry for each line of the text, so positions match. Headers count as marks. */
function looseLines(diff: string): DiffLine[] {
  let inside = false;
  return diff.split('\n').map((line): DiffLine => {
    if (line.startsWith('diff --git ')) inside = false;
    // Inside a hunk, `+++ x` is the added line `++ x`.
    const header = !inside || line.startsWith('@@') || line.startsWith('\\');
    if (line.startsWith('@@')) inside = true;
    const kind = header ? 'hunk' : line.startsWith('+') ? 'add' : line.startsWith('-') ? 'del' : 'same';
    return { kind, text: line.slice(1), number: null };
  });
}

export function FileDiff({ file, cwd }: { file: FileChange; cwd: string }) {
  return (
    <div className="file-diff">
      <div className="file-diff-head">
        <code title={file.path}>{shortPath(file.path, cwd)}</code>
        <span className="muted">{KIND[file.kind]}</span>
        <DiffStat diff={file.diff} />
      </div>
      {file.diff && <DiffLines diff={file.diff} path={file.path} />}
    </div>
  );
}
