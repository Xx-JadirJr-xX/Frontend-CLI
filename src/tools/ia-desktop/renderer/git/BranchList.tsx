import { Archive, Check, Cloud, GitBranch as BranchIcon, Trash2 } from 'lucide-react';
import { useState } from 'react';
import type { GitBranch, GitStash } from '@tools/ia-desktop/shared/git';
import { ConfirmDialog } from '@platform/renderer/ui/ConfirmDialog';
import { folderName, formatAgo } from '@platform/renderer/ui/format';
import type { GitTool } from './useGit';

export function BranchList({ git, onSelect }: { git: GitTool; onSelect: (sha: string) => void }) {
  const [deleting, setDeleting] = useState<GitBranch | null>(null);
  const [dropping, setDropping] = useState<GitStash | null>(null);
  const { branches, stashes } = git.overview!;
  const remove = async (branch: GitBranch) => {
    if ((await git.deleteBranch(branch.name, false)) === 'kept') setDeleting(branch);
  };
  return (
    <div className="branches">
      <h2>Branches</h2>
      <ul>
        {branches.filter(({ remote }) => !remote).map((branch) => (
          <BranchRow key={branch.name} branch={branch} git={git} onSelect={onSelect} onDelete={() => void remove(branch)} />
        ))}
      </ul>
      {branches.some(({ remote }) => remote) && (
        <>
          <h2>No servidor</h2>
          <ul>
            {branches.filter(({ remote }) => remote).map((branch) => (
              <BranchRow key={branch.name} branch={branch} git={git} onSelect={onSelect} />
            ))}
          </ul>
        </>
      )}
      {stashes.length > 0 && (
        <>
          <h2>Guardadas</h2>
          <ul>
            {stashes.map((stash) => (
              <li key={stash.sha}>
                <span className="branch" title={stash.message}>
                  <Archive size={13} aria-hidden />
                  <span className="branch-name">{stash.message}</span>
                  <span className="muted">{formatAgo(stash.date * 1000)}</span>
                </span>
                <button className="link" disabled={git.busy !== null} onClick={() => void git.restoreStash(stash.sha)}>
                  Restaurar
                </button>
                <button className="icon-button" aria-label={`Descartar ${stash.message}`} disabled={git.busy !== null} onClick={() => setDropping(stash)}>
                  <Trash2 size={13} />
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      {deleting && (
        <ConfirmDialog
          title={`Apagar a branch ${deleting.name}?`}
          action="Apagar mesmo assim"
          onConfirm={() => void git.deleteBranch(deleting.name, true)}
          onClose={() => setDeleting(null)}
        >
          <p>Ela tem commits que não foram integrados à branch atual. Se não estiverem em outra branch, você perde o acesso a eles.</p>
        </ConfirmDialog>
      )}
      {dropping && (
        <ConfirmDialog
          title="Descartar as alterações guardadas?"
          action="Descartar"
          onConfirm={() => void git.dropStash(dropping.sha)}
          onClose={() => setDropping(null)}
        >
          <p>“{dropping.message}” será apagada sem ser aplicada.</p>
        </ConfirmDialog>
      )}
    </div>
  );
}

function BranchRow({ branch, git, onSelect, onDelete }: { branch: GitBranch; git: GitTool; onSelect: (sha: string) => void; onDelete?: () => void }) {
  const { name, current, remote, ahead, behind, gone, usedAt, sha } = branch;
  const Icon = current ? Check : remote ? Cloud : BranchIcon;
  const busy = git.busy !== null || Boolean(git.state?.progress);
  return (
    <li data-current={current || undefined}>
      <button className="branch" title={usedAt ? `${name}, em uso em ${usedAt}` : name} onClick={() => onSelect(sha)}>
        <Icon size={13} aria-label={current ? 'Atual' : undefined} aria-hidden={!current} />
        <span className="branch-name">{name}</span>
        {ahead > 0 && <span title={`${ahead} para enviar`}>↑{ahead}</span>}
        {behind > 0 && <span title={`${behind} para receber`}>↓{behind}</span>}
        {gone && <span className="muted">apagada no servidor</span>}
        {usedAt && <span className="muted">em {folderName(usedAt)}</span>}
      </button>
      {!current && !usedAt && (
        <button className="link" disabled={busy} onClick={() => void git.switchBranch(name, remote)}>
          Ir
        </button>
      )}
      {onDelete && !current && !usedAt && (
        <button className="icon-button" aria-label={`Apagar ${name}`} disabled={busy} onClick={onDelete}>
          <Trash2 size={13} />
        </button>
      )}
    </li>
  );
}
