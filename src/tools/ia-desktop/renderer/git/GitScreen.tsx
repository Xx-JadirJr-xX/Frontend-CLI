import { ArrowDown, ArrowUp, LoaderCircle, Plus, RefreshCw } from 'lucide-react';
import { useState, type CSSProperties } from 'react';
import type { EnvStatus, ProviderId } from '@platform/shared/provider';
import { Splitter } from '@platform/renderer/shell/Splitter';
import { useStored } from '@platform/renderer/shell/useStored';
import { folderName } from '@platform/renderer/ui/format';
import { BranchForm } from './BranchForm';
import { BranchList } from './BranchList';
import { CommitGraph } from './CommitGraph';
import { CommitView } from './CommitView';
import { ConflictView } from './ConflictView';
import { GitNotices } from './GitNotices';
import { LocalChanges } from './LocalChanges';
import { useGit, type GitTool } from './useGit';

const BRANCHES_WIDTH = 200;
const DETAILS_WIDTH = 440;

interface Props {
  cwd: string;
  statuses: Partial<Record<ProviderId, EnvStatus>>;
}

export function GitScreen({ cwd, statuses }: Props) {
  const git = useGit(cwd);
  const { overview, commits, changes } = git;
  /** null shows the uncommitted changes. */
  const [selected, setSelected] = useState<string | null>(null);
  const [branches, setBranches] = useStored('git-branches', BRANCHES_WIDTH);
  const [details, setDetails] = useStored('git-details', DETAILS_WIDTH);
  const pending = changes?.files.length ?? 0;
  const progress = git.state?.progress ?? null;
  const conflicts = progress?.conflicts.length ?? 0;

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
      <Toolbar git={git} onShowConflicts={() => setSelected(null)} />
      <div className="git-body" style={{ '--branches': `${branches}px`, '--details': `${details}px` } as CSSProperties}>
        <BranchList git={git} onSelect={select} />
        <Splitter label="Largura das branches" side="left" keep={240} min={140} max={420} value={branches} onChange={setBranches} onReset={() => setBranches(BRANCHES_WIDTH)} />
        <div className="git-history">
          <button className="commit commit-local" aria-current={selected === null} onClick={() => setSelected(null)}>
            {conflicts > 0 ? `${conflicts === 1 ? '1 arquivo' : `${conflicts} arquivos`} em conflito` : pending === 0 ? 'Nenhuma alteração sem commit' : pending === 1 ? '1 arquivo alterado, sem commit' : `${pending} arquivos alterados, sem commit`}
          </button>
          <CommitGraph commits={commits} head={overview.head} selected={selected} onSelect={setSelected} />
          {git.hasMore && (
            <button className="button git-more" onClick={git.showMore}>
              Mostrar commits mais antigos
            </button>
          )}
        </div>
        <Splitter label="Largura dos detalhes" side="right" keep={240} min={280} max={1100} value={details} onChange={setDetails} onReset={() => setDetails(DETAILS_WIDTH)} />
        <section className="git-details" aria-label="Detalhes">
          {selected ? <CommitView key={selected} sha={selected} git={git} onSelect={select} /> : progress ? <ConflictView git={git} progress={progress} statuses={statuses} /> : <LocalChanges git={git} />}
        </section>
      </div>
    </main>
  );
}

function Toolbar({ git, onShowConflicts }: { git: GitTool; onShowConflicts: () => void }) {
  const [branching, setBranching] = useState(false);
  const { branch, head, remotes, branches } = git.overview!;
  const current = branches.find((item) => item.current);
  const busy = git.busy !== null;
  const disabled = busy || Boolean(git.state?.progress);
  const published = current?.upstream && !current.gone;
  return (
    <header className="git-toolbar">
      <div className="git-buttons">
        <h1>{folderName(git.cwd)}</h1>
        <code>{branch ?? (head ? `commit ${head.slice(0, 10)}` : 'sem commits')}</code>
        {remotes.length > 0 && (
          <>
            <button className="button" disabled={busy} onClick={() => void git.fetch()}>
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
      <GitNotices git={git} onShowConflicts={onShowConflicts} />
      {git.error && (
        <p className="error" role="alert">
          {git.error}
        </p>
      )}
    </header>
  );
}
