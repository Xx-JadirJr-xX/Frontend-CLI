import { useState } from 'react';
import type { GitOperation } from '@tools/ia-desktop/shared/git';
import { ConfirmDialog } from '@platform/renderer/ui/ConfirmDialog';
import type { GitTool } from './useGit';

const OPERATION: Record<GitOperation, string> = { merge: 'Merge', rebase: 'Rebase', 'cherry-pick': 'Cherry-pick', revert: 'Reversão' };

/** What is halfway, what needs a decision and what can still be undone. */
export function GitNotices({ git, onShowConflicts }: { git: GitTool; onShowConflicts: () => void }) {
  const [confirming, setConfirming] = useState<'replace' | 'undo' | null>(null);
  const { state, question, overview } = git;
  const disabled = git.busy !== null;
  const progress = state?.progress;
  const undo = state?.undo;
  const branch = overview?.branch;
  return (
    <>
      {progress?.operation && (
        <div className="git-notice" data-tone="warn" role="status">
          <span>
            {OPERATION[progress.operation]} em andamento.{' '}
            {progress.conflicts.length === 0
              ? 'Tudo resolvido, falta continuar.'
              : progress.conflicts.length === 1
                ? 'Falta resolver 1 arquivo.'
                : `Falta resolver ${progress.conflicts.length} arquivos.`}
          </span>
          {progress.conflicts.length > 0 ? (
            <button className="button" onClick={onShowConflicts}>
              Ver conflitos
            </button>
          ) : (
            <button className="button" data-kind="primary" disabled={disabled} onClick={() => void git.continueOperation()}>
              Continuar
            </button>
          )}
          {progress.operation !== 'merge' && (
            <button className="button" disabled={disabled} title="Deixa de fora o commit que está sendo aplicado" onClick={() => void git.skipCommit()}>
              Pular commit
            </button>
          )}
          <button className="button" disabled={disabled} onClick={() => void git.abort()}>
            Cancelar {OPERATION[progress.operation].toLowerCase()}
          </button>
        </div>
      )}
      {question === 'diverged' && (
        <div className="git-notice" data-tone="warn" role="alert">
          <span>Você e o servidor têm commits novos. Como juntar?</span>
          <button className="button" disabled={disabled} title="Cria um commit que une os dois lados" onClick={() => void git.pullDiverged('merge')}>
            Merge
          </button>
          <button className="button" disabled={disabled} title="Refaz os seus commits por cima dos que estão no servidor" onClick={() => void git.pullDiverged('rebase')}>
            Rebase
          </button>
        </div>
      )}
      {question === 'rejected' && (
        <div className="git-notice" data-tone="warn" role="alert">
          <span>O servidor tem commits que não estão na sua branch.</span>
          <button className="button" disabled={disabled} onClick={() => void git.pull()}>
            Fazer pull
          </button>
          <button className="button" data-kind="danger" disabled={disabled} onClick={() => setConfirming('replace')}>
            Substituir no servidor…
          </button>
        </div>
      )}
      {undo && !question && (
        <div className="git-notice">
          <span>Última operação: {undo.label}.</span>
          <button className="button" disabled={disabled} onClick={() => (undo.published ? setConfirming('undo') : void git.undo())}>
            Desfazer
          </button>
        </div>
      )}
      {confirming === 'replace' && (
        <ConfirmDialog
          title={`Substituir ${branch} no servidor?`}
          action="Substituir"
          onConfirm={() => void git.pushReplacing()}
          onClose={() => setConfirming(null)}
        >
          <p>
            É o caso de quem fez rebase ou refez commits já enviados. Quem usa esta branch terá de atualizar a própria cópia. O Git recusa se houver no
            servidor commits que você nunca incorporou.
          </p>
        </ConfirmDialog>
      )}
      {confirming === 'undo' && undo && (
        <ConfirmDialog title={`Desfazer o ${undo.label}?`} action="Desfazer" onConfirm={() => void git.undo()} onClose={() => setConfirming(null)}>
          <p>O resultado já está no servidor. Desfazer muda só a sua cópia, e as duas passam a ser diferentes.</p>
        </ConfirmDialog>
      )}
    </>
  );
}
