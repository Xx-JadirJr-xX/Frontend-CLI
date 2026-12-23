import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { MAX_COMMITS, type GitCommit, type GitOverview, type GitState, type Outcome } from '@tools/ia-desktop/shared/git';
import type { ChangedFile, WorkspaceChanges } from '@tools/ia-desktop/shared/workspace';
import { workMarker } from '../panel/ChangesTab';
import { useApp } from '../store';
import { errorText, samePath } from '@platform/renderer/ui/format';

export const PAGE = 200;

/** Everything the Git screen shows and does. Actions resolve to whether they worked. */
export interface GitTool {
  cwd: string;
  loaded: boolean;
  overview: GitOverview | null;
  commits: GitCommit[];
  changes: WorkspaceChanges | null;
  state: GitState | null;
  /** Something the last pull or push needs the user to decide. */
  question: 'diverged' | 'rejected' | null;
  /** Grows with every new reading of the repository. */
  version: number;
  /** What is happening now, in words. */
  busy: string | null;
  error: string | null;
  /** The outcome of the last action, when it is not visible by itself. */
  done: string | null;
  hasMore: boolean;
  refresh: () => Promise<void>;
  showMore: () => void;
  fetch: () => Promise<boolean>;
  pull: () => Promise<boolean>;
  push: () => Promise<boolean>;
  pullDiverged: (how: 'merge' | 'rebase') => Promise<boolean>;
  pushReplacing: () => Promise<boolean>;
  merge: (ref: string) => Promise<boolean>;
  rebase: (onto: string) => Promise<boolean>;
  cherryPick: (sha: string) => Promise<boolean>;
  revert: (sha: string) => Promise<boolean>;
  continueOperation: () => Promise<boolean>;
  skipCommit: () => Promise<boolean>;
  abort: () => Promise<boolean>;
  undo: () => Promise<boolean>;
  resolveConflict: (path: string, original: string, content: string) => Promise<boolean>;
  takeSide: (path: string, side: 'ours' | 'theirs') => Promise<boolean>;
  commit: (message: string, files: ChangedFile[]) => Promise<boolean>;
  createBranch: (name: string, start: string, checkout: boolean) => Promise<boolean>;
  switchBranch: (name: string, remote: boolean) => Promise<boolean>;
  /** `kept` when only the user can decide. */
  deleteBranch: (name: string, force: boolean) => Promise<boolean | 'kept'>;
  saveStash: (message: string) => Promise<boolean>;
  restoreStash: (sha: string) => Promise<boolean>;
  dropStash: (sha: string) => Promise<boolean>;
}

type Reading = Pick<GitTool, 'overview' | 'commits' | 'changes' | 'state' | 'version'>;

export function useGit(cwd: string): GitTool {
  const [reading, setReading] = useState<Reading>({ overview: null, commits: [], changes: null, state: null, version: 0 });
  const [limit, setLimit] = useState(PAGE);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [question, setQuestion] = useState<GitTool['question']>(null);
  const latest = useRef(0);
  const acting = useRef(false);

  const refresh = useCallback(async () => {
    const version = ++latest.current;
    try {
      const overview = await window.app.gitOverview(cwd);
      const [commits, changes, state] = overview
        ? await Promise.all([window.app.gitCommits(cwd, limit), window.app.getChanges(cwd), window.app.gitState(cwd)])
        : [[], null, null];
      if (version === latest.current) setReading({ overview, commits, changes, state, version });
    } catch (reason) {
      if (version === latest.current) setError(errorText(reason));
    }
  }, [cwd, limit]);

  // The agents working in this folder change it too.
  const marker = useApp((state) =>
    Object.values(state.sessions)
      .filter((session) => samePath(session.cwd, cwd))
      .map(workMarker)
      .join(),
  );
  useEffect(() => {
    const timer = setTimeout(() => void refresh(), marker ? 250 : 0);
    return () => clearTimeout(timer);
  }, [refresh, marker]);
  useEffect(() => {
    const onFocus = () => void refresh();
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [refresh]);

  const actions = useMemo(() => {
    /** Runs one action at a time: Git locks the repository, and a second click would fail. */
    const run = async <T,>(label: string, action: () => Promise<T>, outcome?: string): Promise<T | false> => {
      if (acting.current) return false;
      acting.current = true;
      setBusy(label);
      setError(null);
      setDone(null);
      setQuestion(null);
      try {
        const result = await action();
        if (outcome) setDone(outcome);
        return result;
      } catch (reason) {
        setError(errorText(reason));
        return false;
      } finally {
        // Even a failure may have changed something.
        await refresh();
        useApp.getState().repositoryChanged();
        acting.current = false;
        setBusy(null);
      }
    };
    const act = async (label: string, action: () => Promise<void>, outcome?: string) =>
      (await run(label, async () => (await action(), true), outcome)) === true;
    /** For what may stop at a conflict, which the screen then shows. */
    const integrate = async (label: string, action: () => Promise<Outcome>, outcome: string) => {
      const result = await run(label, action);
      if (result === 'done') setDone(outcome);
      if (result === 'nothing') setDone('Não havia nada novo para trazer.');
      return result === 'done' || result === 'nothing';
    };
    const api = window.app;
    return {
      fetch: () => act('Buscando no servidor…', () => api.gitFetch(cwd), 'Informações do servidor atualizadas.'),
      pull: async () => {
        const result = await run('Recebendo commits…', async () => ((await api.gitPull(cwd)) ? 'updated' : 'diverged'));
        if (result === 'updated') setDone('Branch atualizada.');
        if (result === 'diverged') setQuestion('diverged');
        return result === 'updated';
      },
      push: async () => {
        const result = await run('Enviando commits…', async () => ((await api.gitPush(cwd)) ? 'sent' : 'rejected'));
        if (result === 'sent') setDone('Commits enviados.');
        if (result === 'rejected') setQuestion('rejected');
        return result === 'sent';
      },
      pullDiverged: (how: 'merge' | 'rebase') => integrate('Juntando com o servidor…', () => api.gitPullDiverged(cwd, how), 'Branch atualizada.'),
      pushReplacing: () => act('Substituindo no servidor…', () => api.gitPushReplacing(cwd), 'Branch substituída no servidor.'),
      merge: (ref: string) => integrate('Integrando a branch…', () => api.gitMerge(cwd, ref), 'Merge feito.'),
      rebase: (onto: string) => integrate('Fazendo o rebase…', () => api.gitRebase(cwd, onto), 'Rebase feito.'),
      cherryPick: (sha: string) => integrate('Trazendo o commit…', () => api.gitCherryPick(cwd, sha), 'Commit trazido.'),
      revert: (sha: string) => integrate('Revertendo o commit…', () => api.gitRevert(cwd, sha), 'Commit revertido.'),
      continueOperation: () => integrate('Continuando…', () => api.gitContinue(cwd), 'Operação concluída.'),
      skipCommit: () => integrate('Pulando o commit…', () => api.gitSkip(cwd), 'Operação concluída.'),
      abort: () => act('Cancelando…', () => api.gitAbort(cwd), 'Operação cancelada. Tudo voltou ao que era.'),
      undo: () => act('Desfazendo…', () => api.gitUndo(cwd), 'Operação desfeita.'),
      resolveConflict: (path: string, original: string, content: string) => act('Resolvendo…', () => api.gitResolveConflict(cwd, path, original, content)),
      takeSide: (path: string, side: 'ours' | 'theirs') => act('Resolvendo…', () => api.gitTakeSide(cwd, path, side)),
      commit: (message: string, files: ChangedFile[]) =>
        act('Fazendo o commit…', () => api.gitCommitFiles(cwd, message, files.map(({ path, from }) => ({ path, from })))),
      createBranch: (name: string, start: string, checkout: boolean) => act('Criando a branch…', () => api.gitCreateBranch(cwd, name, start, checkout)),
      switchBranch: (name: string, remote: boolean) => act(`Indo para ${name}…`, () => api.gitSwitchBranch(cwd, name, remote)),
      deleteBranch: async (name: string, force: boolean) => {
        const result = await run('Apagando a branch…', async () => ((await api.gitDeleteBranch(cwd, name, force)) ? 'deleted' : 'kept'));
        return result === 'kept' ? ('kept' as const) : result !== false;
      },
      saveStash: (message: string) => act('Guardando as alterações…', () => api.gitSaveStash(cwd, message)),
      restoreStash: (sha: string) => act('Restaurando…', () => api.gitRestoreStash(cwd, sha)),
      dropStash: (sha: string) => act('Descartando…', () => api.gitDropStash(cwd, sha)),
    };
  }, [cwd, refresh]);

  return {
    ...reading,
    ...actions,
    cwd,
    loaded: reading.version > 0,
    busy,
    error,
    done,
    question,
    hasMore: reading.commits.length >= limit && limit < MAX_COMMITS,
    refresh,
    showMore: () => setLimit(Math.min(limit + PAGE, MAX_COMMITS)),
  };
}
