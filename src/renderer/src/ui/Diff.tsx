import { memo } from 'react';
import type { FileChange } from '@shared/session';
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

export const DiffLines = memo(function DiffLines({ diff }: { diff: string }) {
  return (
    <pre className="diff">
      {diff.split('\n').map((line, index) => {
        // A bare marker separates edits whose position is unknown.
        if (line === '@@') return index > 0 && <hr key={index} />;
        const kind = line.startsWith('@@') ? 'hunk' : line.startsWith('+') ? 'add' : line.startsWith('-') ? 'del' : undefined;
        return (
          <span key={index} data-line={kind}>
            {line || ' '}
            {'\n'}
          </span>
        );
      })}
    </pre>
  );
});

export function FileDiff({ file, cwd }: { file: FileChange; cwd: string }) {
  return (
    <div className="file-diff">
      <div className="file-diff-head">
        <code title={file.path}>{shortPath(file.path, cwd)}</code>
        <span className="muted">{KIND[file.kind]}</span>
        <DiffStat diff={file.diff} />
      </div>
      {file.diff && <DiffLines diff={file.diff} />}
    </div>
  );
}
