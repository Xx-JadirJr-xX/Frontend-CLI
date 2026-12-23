import { ArrowDown, ArrowUp, LoaderCircle, Plus, RefreshCw } from 'lucide-react';
import { useState } from 'react';
import { folderName } from '../ui/format';
import { BranchForm } from './BranchForm';
import { BranchList } from './BranchList';
import { CommitGraph } from './CommitGraph';
import { CommitView } from './CommitView';
import { LocalChanges } from './LocalChanges';
import { useGit, type GitTool } from './useGit';

export function GitScreen({ cwd }: { cwd: string }) {
  const git = useGit(cwd);
  const { overview, commits, changes } = git;
  /** null shows the uncommitted changes. */
  const [selected, setSelected] = useState<string | null>(null);
  const pending = changes?.files.length ?? 0;

  const select = (sha: string) => {
    setSelected(sha);
    document.getElementById(`commit-${sha}`)?.scrollIntoView({ block: 'nearest' });
  };

  if (!git.loaded) return <main className="git">{git.error && <p className="error panel-note">{git.error}</p>}</main>;
  if (!overview) {
    return (
      <main className="git">
        <p className="panel-note">{folderName(cwd)} não é um repositório Git. Para criar um, rode git init no terminal.</p>
      </main>
    );
  }
  return (
    <main className="git">
      <Toolbar git={git} />
      <div className="git-body">
        <BranchList git={git} onSelect={select} />
        <div className="git-history">
          <button className="commit commit-local" aria-current={selected === null} onClick={() => setSelected(null)}>
            {pending === 0 ? 'Nenhuma alteração sem commit' : pending === 1 ? '1 arquivo alterado, sem commit' : `${pending} arquivos alterados, sem commit`}
          </button>
          <CommitGraph commits={commits} head={overview.head} selected={selected} onSelect={setSelected} />
          {git.hasMore && (
            <button className="button git-more" onClick={git.showMore}>
              Mostrar commits mais antigos
            </button>
          )}
        </div>
        <section className="git-details" aria-label="Detalhes">
          {selected ? <CommitView key={selected} sha={selected} git={git} onSelect={select} /> : <LocalChanges git={git} />}
        </section>
      </div>
    </main>
  );
}

function Toolbar({ git }: { git: GitTool }) {
  const [branching, setBranching] = useState(false);
  const { branch, head, remotes, branches } = git.overview!;
  const current = branches.find((item) => item.current);
  const disabled = git.busy !== null;
  const published = current?.upstream && !current.gone;
  return (
    <header className="git-toolbar">
      <div className="git-buttons">
        <h1>{folderName(git.cwd)}</h1>
        <code>{branch ?? (head ? `commit ${head.slice(0, 10)}` : 'sem commits')}</code>
        {remotes.length > 0 && (
          <>
            <button className="button" disabled={disabled} onClick={() => void git.fetch()}>
              <RefreshCw size={14} aria-hidden /> Fetch
            </button>
            <button className="button" disabled={disabled || !published} onClick={() => void git.pull()}>
              <ArrowDown size={14} aria-hidden /> Pull{current?.behind ? ` ${current.behind}` : ''}
            </button>
            <button className="button" disabled={disabled || !branch || !head} onClick={() => void git.push()}>
              <ArrowUp size={14} aria-hidden /> {published ? `Push${current.ahead ? ` ${current.ahead}` : ''}` : 'Publicar branch'}
            </button>
          </>
        )}
        {head && (
          <button className="button" aria-expanded={branching} onClick={() => setBranching(!branching)}>
            <Plus size={14} aria-hidden /> Branch
          </button>
        )}
        {git.busy && (
          <span className="working" role="status">
            <LoaderCircle size={14} className="spin" aria-hidden /> {git.busy}
          </span>
        )}
        {!git.busy && git.done && <span role="status">{git.done}</span>}
      </div>
      {branching && head && (
        <BranchForm start={head} disabled={disabled} onCreate={(name, start, checkout) => void git.createBranch(name, start, checkout).then((ok) => ok && setBranching(false))} />
      )}
      {git.error && (
        <p className="error" role="alert">
          {git.error}
        </p>
      )}
    </header>
  );
}
