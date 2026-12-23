import { PROVIDERS } from '@shared/provider';
import type { GitApi } from '@shared/ipc';
import { sessionStatus } from '@shared/session';
import type { SessionManager } from './sessions/manager';
import * as valid from './validation';
import * as actions from './workspace/actions';
import { GitError, repositoryRoot } from './workspace/git';
import * as history from './workspace/history';

/**
 * Refuses to change files while an agent works on them: it would go on from what
 * it read before, or have its own edits swept into the user's operation.
 */
export async function assertNobodyWorking(sessions: Pick<SessionManager, 'list'>, cwd: string): Promise<void> {
  const active = sessions.list().filter((session) => ['running', 'waiting'].includes(sessionStatus(session)));
  if (!active.length) return;
  const root = await repositoryRoot(cwd);
  for (const session of active) {
    if ((await repositoryRoot(session.cwd)) === root) {
      throw new GitError(`O ${PROVIDERS[session.provider].name} está trabalhando nesta pasta, em "${session.title}". Espere terminar ou interrompa a conversa.`);
    }
  }
}

export function gitApi(trusted: (cwd: string) => string, sessions: SessionManager): GitApi {
  const idle = async (value: string): Promise<string> => {
    const cwd = trusted(value);
    await assertNobodyWorking(sessions, cwd);
    return cwd;
  };
  return {
    gitOverview: async (cwd) => history.overview(trusted(cwd)),
    gitCommits: async (cwd, limit) => history.commits(trusted(cwd), valid.commitLimit.parse(limit)),
    gitCommit: async (cwd, sha) => history.commitDetails(trusted(cwd), valid.id.parse(sha)),
    gitCommitDiff: async (cwd, sha, file) => history.commitFileDiff(trusted(cwd), valid.id.parse(sha), valid.movedFile.parse(file)),
    gitCommitFiles: async (cwd, message, files) => actions.commitFiles(await idle(cwd), valid.message.parse(message), valid.movedFile.array().parse(files)),
    gitFetch: async (cwd) => actions.fetchAll(trusted(cwd)),
    gitPull: async (cwd) => actions.pull(await idle(cwd)),
    gitPush: async (cwd) => actions.push(trusted(cwd)),
    gitCreateBranch: async (cwd, name, start, checkout) =>
      actions.createBranch(checkout ? await idle(cwd) : trusted(cwd), valid.id.parse(name), valid.id.parse(start), checkout === true),
    gitSwitchBranch: async (cwd, name, remote) => actions.switchBranch(await idle(cwd), valid.id.parse(name), remote === true),
    gitDeleteBranch: async (cwd, name, force) => actions.deleteBranch(trusted(cwd), valid.id.parse(name), force === true),
    gitSaveStash: async (cwd, message) => actions.saveStash(await idle(cwd), valid.note.parse(message)),
    gitRestoreStash: async (cwd, sha) => actions.restoreStash(await idle(cwd), valid.id.parse(sha)),
    gitDropStash: async (cwd, sha) => actions.dropStash(trusted(cwd), valid.id.parse(sha)),
  };
}
