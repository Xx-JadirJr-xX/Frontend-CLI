import { CircleAlert, GitBranch, LoaderCircle } from 'lucide-react';
import { useEffect, useState } from 'react';
import { sessionStatus, type SessionSnapshot } from '@platform/shared/session';
import type { RepositorySummary } from '@tools/ia-desktop/shared/workspace';
import { workMarker } from '../panel/ChangesTab';
import { useApp } from '../store';
import { formatCost, formatTime, formatTokens } from '@platform/renderer/ui/format';

/** The state of things at a glance: the project on the left, the conversation and the account on the right. */
export function StatusBar() {
  const { view, sessions, show } = useApp();
  const session = view.screen === 'session' ? sessions[view.id] : undefined;
  const cwd = session?.cwd ?? (view.screen === 'git' ? view.cwd : undefined);
  const all = Object.values(sessions);
  const waiting = all.filter((item) => sessionStatus(item) === 'waiting');
  const running = all.filter((item) => sessionStatus(item) === 'running');
  return (
    <footer className="statusbar" aria-label="Barra de status">
      {cwd && <Repository cwd={cwd} marker={session ? workMarker(session) : ''} />}
      {waiting.length > 0 && (
        <button data-tone="warn" onClick={() => show({ screen: 'session', id: waiting[0]!.id })}>
          <CircleAlert size={13} aria-hidden /> {waiting.length === 1 ? '1 conversa espera você' : `${waiting.length} conversas esperam você`}
        </button>
      )}
      {running.length > 0 && (
        <button onClick={() => show({ screen: 'session', id: running[0]!.id })}>
          <LoaderCircle size={13} className="spin" aria-hidden /> {running.length === 1 ? '1 trabalhando' : `${running.length} trabalhando`}
        </button>
      )}
      {session && <Usage session={session} />}
    </footer>
  );
}

function Repository({ cwd, marker }: { cwd: string; marker: string }) {
  const show = useApp((state) => state.show);
  const version = useApp((state) => state.repositoryVersion);
  const [found, setFound] = useState<{ cwd: string; summary: RepositorySummary | null } | null>(null);
  useEffect(() => {
    let current = true;
    const read = () =>
      void window.app.getSummary(cwd).then(
        (summary) => current && setFound({ cwd, summary }),
        () => current && setFound(null),
      );
    const timer = setTimeout(read, 300);
    window.addEventListener('focus', read);
    return () => {
      current = false;
      clearTimeout(timer);
      window.removeEventListener('focus', read);
    };
  }, [cwd, marker, version]);
  if (found?.cwd !== cwd || !found.summary) return null;
  const { branch, changed } = found.summary;
  return (
    <button title="Abrir o Git" onClick={() => show({ screen: 'git', cwd })}>
      <GitBranch size={13} aria-hidden /> <span className="statusbar-branch">{branch ?? 'sem branch'}</span>
      {changed > 0 && <span>{changed === 1 ? '1 alteração' : `${changed} alterações`}</span>}
    </button>
  );
}

function Usage({ session: { usage, provider } }: { session: SessionSnapshot }) {
  const limits = useApp((state) => state.limits[provider]);
  const context = usage?.contextUsed && usage.contextWindow ? Math.round((usage.contextUsed / usage.contextWindow) * 100) : null;
  return (
    <span className="statusbar-usage" data-testid="usage">
      {context !== null && (
        <span data-tone={context >= 80 ? 'warn' : undefined} title={`${formatTokens(usage!.contextUsed!)} de ${formatTokens(usage!.contextWindow!)} tokens`}>
          Contexto {context}%
        </span>
      )}
      {usage && (
        <span className="statusbar-detail" title={`${formatTokens(usage.cached)} vieram do cache`}>
          {formatTokens(usage.input)} de entrada, {formatTokens(usage.output)} de saída
        </span>
      )}
      {usage?.costUsd != null && <span className="statusbar-detail" title="Estimativa do CLI, não é uma cobrança">≈ {formatCost(usage.costUsd)}</span>}
      {limits?.map(({ label, usedPercent, resetsAt }) => (
        <span key={label} data-tone={usedPercent >= 80 ? 'warn' : undefined} title={resetsAt ? `Renova ${formatTime(resetsAt)}` : undefined}>
          Limite de {label}: {usedPercent}%
        </span>
      ))}
    </span>
  );
}
