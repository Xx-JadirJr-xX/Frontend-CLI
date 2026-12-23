import type { GitApi } from '@tools/ia-desktop/shared/ipc';
import * as valid from './validation';
import * as actions from './workspace/actions';
import * as history from './workspace/history';
import * as integrate from './workspace/integrate';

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
    gitPullDiverged: async (cwd, how) => alone(trusted(cwd), () => integrate.pullDiverged(cwd, valid.integration.parse(how))),
    gitPushReplacing: async (cwd) => integrate.pushReplacing(trusted(cwd)),
    gitState: async (cwd) => integrate.state(trusted(cwd)),
    gitMerge: async (cwd, ref) => alone(trusted(cwd), () => integrate.merge(cwd, valid.id.parse(ref))),
    gitRebase: async (cwd, onto) => alone(trusted(cwd), () => integrate.rebase(cwd, valid.id.parse(onto))),
    gitCherryPick: async (cwd, sha) => alone(trusted(cwd), () => integrate.cherryPick(cwd, valid.id.parse(sha))),
    gitRevert: async (cwd, sha) => alone(trusted(cwd), () => integrate.revert(cwd, valid.id.parse(sha))),
    gitContinue: async (cwd) => alone(trusted(cwd), () => integrate.continueOperation(cwd)),
    gitSkip: async (cwd) => alone(trusted(cwd), () => integrate.skipCommit(cwd)),
    gitAbort: async (cwd) => alone(trusted(cwd), () => integrate.abortOperation(cwd)),
    gitUndo: async (cwd) => alone(trusted(cwd), () => integrate.undo(cwd)),
    gitReadConflict: async (cwd, path) => integrate.readConflict(trusted(cwd), valid.path.parse(path)),
    gitResolveConflict: async (cwd, path, original, content) =>
      alone(trusted(cwd), () => integrate.resolveConflict(cwd, valid.path.parse(path), valid.fileText.parse(original), valid.fileText.parse(content))),
    gitTakeSide: async (cwd, path, side) => alone(trusted(cwd), () => integrate.takeSide(cwd, valid.path.parse(path), valid.side.parse(side))),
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
