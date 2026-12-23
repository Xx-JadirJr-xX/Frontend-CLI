import { Plus, SlidersHorizontal, X } from 'lucide-react';
import { PROVIDER_IDS, PROVIDERS, isReady, type EnvStatus, type ProviderId } from '@shared/provider';
import { sessionStatus, type SessionStatus } from '@shared/session';
import { useApp } from './store';
import { folderName } from './ui/format';

export const STATUS_LABEL: Record<SessionStatus, string> = {
  waiting: 'Aguardando você',
  running: 'Trabalhando',
  idle: 'Concluída',
  closed: 'Encerrada',
};

export function Sidebar({ statuses }: { statuses: Partial<Record<ProviderId, EnvStatus>> }) {
  const { sessions, view, show, closeSession } = useApp();
  const pending = PROVIDER_IDS.filter((id) => statuses[id] && !isReady(statuses[id])).length;
  return (
    <nav className="sidebar" aria-label="Conversas">
      <button className="button sidebar-new" onClick={() => show({ screen: 'new' })}>
        <Plus size={15} aria-hidden /> Nova conversa
      </button>
      <ul className="session-list">
        {Object.values(sessions)
          .toReversed()
          .map((session) => {
            const status = sessionStatus(session);
            const active = view.screen === 'session' && view.id === session.id;
            return (
              <li key={session.id} data-active={active || undefined}>
                <button className="session-link" aria-current={active} onClick={() => show({ screen: 'session', id: session.id })}>
                  <span className="status-dot" data-status={status} role="img" aria-label={STATUS_LABEL[status]} />
                  <span className="session-name">{session.title}</span>
                  <span className="session-meta">
                    <b data-provider={session.provider}>{PROVIDERS[session.provider].name}</b> {folderName(session.cwd)}
                  </span>
                </button>
                <button className="icon-button" aria-label={`Fechar ${session.title}`} onClick={() => void closeSession(session.id)}>
                  <X size={14} />
                </button>
              </li>
            );
          })}
      </ul>
      <button className="sidebar-foot" aria-current={view.screen === 'environment'} onClick={() => show({ screen: 'environment' })}>
        <SlidersHorizontal size={15} aria-hidden /> Ambiente
        {pending > 0 && <span className="badge">{pending === 1 ? '1 pendência' : `${pending} pendências`}</span>}
      </button>
    </nav>
  );
}
