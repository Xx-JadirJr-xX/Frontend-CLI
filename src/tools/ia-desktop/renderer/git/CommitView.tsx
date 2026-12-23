import { useEffect, useState } from 'react';
import type { CommitDetails, CommitFile } from '@tools/ia-desktop/shared/git';
import { errorText } from '@platform/renderer/ui/format';
import { BranchForm } from './BranchForm';
import { FileRow } from './FileRow';
import type { GitTool } from './useGit';

const fullDate = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'long', timeStyle: 'short' });

export function CommitView({ sha, git, onSelect }: { sha: string; git: GitTool; onSelect: (sha: string) => void }) {
  const { cwd } = git;
  const [commit, setCommit] = useState<CommitDetails | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [branching, setBranching] = useState(false);
  useEffect(() => {
    let current = true;
    window.app.gitCommit(cwd, sha).then(
      (details) => current && setCommit(details),
      (reason: unknown) => current && setError(errorText(reason)),
    );
    return () => {
      current = false;
    };
  }, [cwd, sha]);

  if (error) return <p className="error panel-note">{error}</p>;
  if (!commit) return null;
  const [subject, ...body] = commit.message.split('\n');
  const { branch, branches } = git.overview!;
  const here = branches.filter((item) => item.sha === sha && !item.current);
  const canIntegrate = branch !== null && !git.state?.progress;
  const disabled = git.busy !== null;
  return (
    <>
      <div className="git-section">
        <h2>{subject || '(sem mensagem)'}</h2>
        {body.join('\n').trim() && <pre className="commit-body">{body.join('\n').trim()}</pre>}
        <p className="muted">
          {commit.author}, {fullDate.format(new Date(commit.date * 1000))}
        </p>
        <p className="muted">
          <code title={sha}>{sha.slice(0, 10)}</code>
          {commit.parents.map((parent) => (
            <span key={parent}>
              {' '}
              ← <button className="link mono" onClick={() => onSelect(parent)}>{parent.slice(0, 10)}</button>
            </span>
          ))}
        </p>
        <div className="git-buttons">
          <button className="button" aria-expanded={branching} onClick={() => setBranching(!branching)}>
            Criar branch aqui
          </button>
          {canIntegrate && (
            <>
              <button className="button" disabled={disabled} title="Aplica este commit na branch atual" onClick={() => void git.cherryPick(sha)}>
                Cherry-pick
              </button>
              <button className="button" disabled={disabled} title="Cria um commit que desfaz este" onClick={() => void git.revert(sha)}>
                Reverter
              </button>
            </>
          )}
        </div>
        {canIntegrate &&
          here.map(({ name, ref }) => (
            <div key={name} className="git-buttons">
              <button className="button" disabled={disabled} onClick={() => void git.merge(ref)}>
                Merge de {name} em {branch}
              </button>
              <button className="button" disabled={disabled} title={`Refaz os commits de ${branch} por cima de ${name}`} onClick={() => void git.rebase(ref)}>
                Rebase de {branch} sobre {name}
              </button>
            </div>
          ))}
        {branching && (
          <BranchForm
            start={sha}
            disabled={git.busy !== null}
            onCreate={(name, start, checkout) => void git.createBranch(name, start, checkout).then((done) => done && setBranching(false))}
          />
        )}
      </div>
      {commit.files.length === 0 && <p className="panel-note">Este commit não altera arquivos.</p>}
      <ul className="change-list">
        {commit.files.map((file) => (
          <CommitFileRow key={file.path} cwd={cwd} sha={sha} file={file} />
        ))}
      </ul>
    </>
  );
}

function CommitFileRow({ cwd, sha, file }: { cwd: string; sha: string; file: CommitFile }) {
  // A commit never changes, so one loader per row is enough.
  const [load] = useState(() => () => window.app.gitCommitDiff(cwd, sha, file));
  return <FileRow file={file} load={load} />;
}
