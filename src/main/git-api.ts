import type { GitApi } from '@shared/ipc';
import * as valid from './validation';
import * as actions from './workspace/actions';
import * as history from './workspace/history';

/** `alone` runs what changes files, and refuses while an agent works in the repository. */
export function gitApi(trusted: (cwd: string) => string, alone: <T>(cwd: string, run: () => Promise<T>) => Promise<T>): GitApi {
  return {
    gitOverview: async (cwd) => history.overview(trusted(cwd)),
    gitCommits: async (cwd, limit) => history.commits(trusted(cwd), valid.commitLimit.parse(limit)),
    gitCommit: async (cwd, sha) => history.commitDetails(trusted(cwd), valid.id.parse(sha)),
    gitCommitDiff: async (cwd, sha, file) => history.commitFileDiff(trusted(cwd), valid.id.parse(sha), valid.movedFile.parse(file)),
    gitCommitFiles: async (cwd, message, files) => alone(trusted(cwd), () => actions.commitFiles(cwd, valid.message.parse(message), valid.movedFile.array().parse(files))),
    gitFetch: async (cwd) => actions.fetchAll(trusted(cwd)),
    gitPull: async (cwd) => alone(trusted(cwd), () => actions.pull(cwd)),
    gitPush: async (cwd) => actions.push(trusted(cwd)),
    async gitCreateBranch(cwd, name, start, checkout) {
      const create = () => actions.createBranch(trusted(cwd), valid.id.parse(name), valid.id.parse(start), checkout === true);
      await (checkout ? alone(trusted(cwd), create) : create());
    },
    gitSwitchBranch: async (cwd, name, remote) => alone(trusted(cwd), () => actions.switchBranch(cwd, valid.id.parse(name), remote === true)),
    gitDeleteBranch: async (cwd, name, force) => actions.deleteBranch(trusted(cwd), valid.id.parse(name), force === true),
    gitSaveStash: async (cwd, message) => alone(trusted(cwd), () => actions.saveStash(cwd, valid.note.parse(message))),
    gitRestoreStash: async (cwd, sha) => alone(trusted(cwd), () => actions.restoreStash(cwd, valid.id.parse(sha))),
    gitDropStash: async (cwd, sha) => actions.dropStash(trusted(cwd), valid.id.parse(sha)),
  };
}
