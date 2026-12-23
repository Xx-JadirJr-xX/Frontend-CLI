import { useCallback, useState, type FormEvent } from 'react';
import type { ChangedFile } from '@tools/ia-desktop/shared/workspace';
import { FileRow } from './FileRow';
import type { GitTool } from './useGit';

/** Uncommitted work: which files go into the next commit, and what to do with the rest. */
export function LocalChanges({ git }: { git: GitTool }) {
  const files = git.changes?.files ?? [];
  // What was left out, not what goes in: a file that shows up later is included, as the user expects.
  const [skipped, setSkipped] = useState<ReadonlySet<string>>(new Set());
  const [message, setMessage] = useState('');
  const chosen = files.filter(({ path }) => !skipped.has(path));
  const disabled = git.busy !== null;

  const toggle = (path: string) => {
    const next = new Set(skipped);
    if (!next.delete(path)) next.add(path);
    setSkipped(next);
  };
  const commit = (event: FormEvent) => {
    event.preventDefault();
    if (message.trim() && chosen.length) void git.commit(message, chosen).then((done) => done && setMessage(''));
  };

  if (!files.length) return <p className="panel-note">Nenhuma alteração desde o último commit.</p>;
  return (
    <>
      <form className="git-section" onSubmit={commit}>
        <textarea
          className="field"
          rows={3}
          aria-label="Mensagem do commit"
          placeholder="Mensagem do commit"
          value={message}
          onChange={(event) => setMessage(event.target.value)}
        />
        <div className="git-buttons">
          <button className="button" data-kind="primary" disabled={disabled || !message.trim() || !chosen.length}>
            Fazer commit de {chosen.length === 1 ? '1 arquivo' : `${chosen.length} arquivos`}
          </button>
          <button type="button" className="button" disabled={disabled} onClick={() => void git.saveStash(message).then((done) => done && setMessage(''))}>
            Guardar tudo para depois
          </button>
        </div>
      </form>
      <div className="git-all">
        <label className="check">
          <input
            type="checkbox"
            checked={chosen.length === files.length}
            ref={(box) => {
              if (box) box.indeterminate = chosen.length > 0 && chosen.length < files.length;
            }}
            onChange={() => setSkipped(chosen.length === files.length ? new Set(files.map(({ path }) => path)) : new Set())}
          />
          {chosen.length} de {files.length} no commit
        </label>
      </div>
      <ul className="change-list">
        {files.map((file) => (
          <LocalFile key={file.path} cwd={git.cwd} file={file} version={git.version} included={!skipped.has(file.path)} onToggle={() => toggle(file.path)} />
        ))}
      </ul>
    </>
  );
}

function LocalFile({ cwd, file, version, included, onToggle }: {
  cwd: string;
  file: ChangedFile;
  version: number;
  included: boolean;
  onToggle: () => void;
}) {
  // `version` marks a new reading of the folder, even when this file's counts did not change.
  const load = useCallback(() => (void version, window.app.getFileDiff(cwd, file)), [cwd, file, version]);
  return (
    <FileRow file={file} load={load}>
      <input type="checkbox" checked={included} aria-label={`Incluir ${file.path}`} onChange={onToggle} />
    </FileRow>
  );
}
