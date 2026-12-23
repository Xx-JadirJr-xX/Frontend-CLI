import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { MAX_COMMITS, type GitCommit, type GitOverview } from '@shared/git';
import type { ChangedFile, WorkspaceChanges } from '@shared/workspace';
import { workMarker } from '../panel/ChangesTab';
import { useApp } from '../store';
import { errorText, samePath } from '../ui/format';

export const PAGE = 200;

/** Everything the Git screen shows and does. Actions resolve to whether they worked. */
export interface GitTool {
  cwd: string;
  loaded: boolean;
  overview: GitOverview | null;
  commits: GitCommit[];
  changes: WorkspaceChanges | null;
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
  commit: (message: string, files: ChangedFile[]) => Promise<boolean>;
  createBranch: (name: string, start: string, checkout: boolean) => Promise<boolean>;
  switchBranch: (name: string, remote: boolean) => Promise<boolean>;
  /** `kept` when only the user can decide. */
  deleteBranch: (name: string, force: boolean) => Promise<boolean | 'kept'>;
  saveStash: (message: string) => Promise<boolean>;
  restoreStash: (sha: string) => Promise<boolean>;
  dropStash: (sha: string) => Promise<boolean>;
}

type Reading = Pick<GitTool, 'overview' | 'commits' | 'changes' | 'version'>;

export function useGit(cwd: string): GitTool {
  const [reading, setReading] = useState<Reading>({ overview: null, commits: [], changes: null, version: 0 });
  const [limit, setLimit] = useState(PAGE);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const latest = useRef(0);
  const acting = useRef(false);

  const refresh = useCallback(async () => {
    const version = ++latest.current;
    try {
      const overview = await window.dueto.gitOverview(cwd);
      const [commits, changes] = overview ? await Promise.all([window.dueto.gitCommits(cwd, limit), window.dueto.getChanges(cwd)]) : [[], null];
      if (version === latest.current) setReading({ overview, commits, changes, version });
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
        acting.current = false;
        setBusy(null);
      }
    };
    const act = async (label: string, action: () => Promise<void>, outcome?: string) =>
      (await run(label, async () => (await action(), true), outcome)) === true;
    const api = window.dueto;
    return {
      fetch: () => act('Buscando no servidor…', () => api.gitFetch(cwd), 'Informações do servidor atualizadas.'),
      pull: () => act('Recebendo commits…', () => api.gitPull(cwd), 'Branch atualizada.'),
      push: () => act('Enviando commits…', () => api.gitPush(cwd), 'Commits enviados.'),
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
    hasMore: reading.commits.length >= limit && limit < MAX_COMMITS,
    refresh,
    showMore: () => setLimit(Math.min(limit + PAGE, MAX_COMMITS)),
  };
}
