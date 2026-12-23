import { Cable, Folder, GitBranch, Plus, Settings, X } from 'lucide-react';
import { useState } from 'react';
import { PROVIDER_IDS, PROVIDERS, isReady, type EnvStatus, type ProviderId } from '@shared/provider';
import { sessionStatus, type SessionSnapshot, type SessionStatus } from '@shared/session';
import type { HistoryEntry, Project } from '@shared/workspace';
import { useApp } from './store';
import { errorText, folderName, formatAgo, samePath } from './ui/format';

export const STATUS_LABEL: Record<SessionStatus, string> = {
  waiting: 'Aguardando você',
  running: 'Trabalhando',
  idle: 'Concluída',
  closed: 'Encerrada',
};

const SHORT_LIST = 5;

/** Every folder with something to show: the saved projects and the ones with a conversation open. */
export function groupByProject(projects: Project[], sessions: SessionSnapshot[]) {
  const groups = projects.map((project) => ({ ...project, open: [] as SessionSnapshot[] }));
  for (const session of sessions) {
    let group = groups.find(({ path }) => samePath(path, session.project));
    if (!group) groups.unshift((group = { path: session.project, history: [], failed: [], open: [] }));
    group.open.unshift(session);
  }
  for (const group of groups) {
    const open = new Set(group.open.map(({ nativeId }) => nativeId));
    group.history = group.history.filter(({ nativeId }) => !open.has(nativeId));
  }
  return groups;
}

export function Sidebar({ statuses }: { statuses: Partial<Record<ProviderId, EnvStatus>> }) {
  const { sessions, projects, view, show, message } = useApp();
  const [error, setError] = useState<string | null>(null);
  const pending = PROVIDER_IDS.filter((id) => statuses[id] && !isReady(statuses[id])).length;
  const attempt = (action: Promise<void>) => {
    setError(null);
    action.catch((reason: unknown) => setError(errorText(reason)));
  };
  return (
    <nav className="sidebar" aria-label="Conversas">
      <button className="button sidebar-new" onClick={() => show({ screen: 'new' })}>
        <Plus size={15} aria-hidden /> Nova conversa
      </button>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {message && (
        <p className="hint" role="status">
          {message}
        </p>
      )}
      <div className="session-list">
        {groupByProject(projects, Object.values(sessions)).map((group) => (
          <ProjectGroup key={group.path.toLowerCase()} group={group} attempt={attempt} />
        ))}
      </div>
      <button className="sidebar-foot" aria-current={view.screen === 'environment'} onClick={() => show({ screen: 'environment' })}>
        <Cable size={15} aria-hidden /> Ambiente
        {pending > 0 && <span className="badge">{pending === 1 ? '1 pendência' : `${pending} pendências`}</span>}
      </button>
      <button className="sidebar-foot" aria-current={view.screen === 'settings'} onClick={() => show({ screen: 'settings' })}>
        <Settings size={15} aria-hidden /> Configurações
      </button>
    </nav>
  );
}

function ProjectGroup({ group, attempt }: { group: ReturnType<typeof groupByProject>[number]; attempt: (action: Promise<void>) => void }) {
  const { removeProject, openHistory, view, show } = useApp();
  const [expanded, setExpanded] = useState(false);
  const { path, open, history, failed } = group;
  const visible = expanded ? history : history.slice(0, SHORT_LIST);
  const name = folderName(path);
  return (
    <section className="project">
      <header>
        <Folder size={14} aria-hidden />
        <h2 title={path}>{name}</h2>
        <button
          className="icon-button"
          aria-label={`Git de ${name}`}
          title="Git"
          aria-current={view.screen === 'git' && samePath(view.cwd, path)}
          onClick={() => show({ screen: 'git', cwd: path })}
        >
          <GitBranch size={14} />
        </button>
        {open.length === 0 && (
          <button className="icon-button" aria-label={`Tirar ${name} da lista`} title="Tirar da lista" onClick={() => attempt(removeProject(path))}>
            <X size={14} />
          </button>
        )}
      </header>
      <ul>
        {open.map((session) => (
          <OpenSession key={session.id} session={session} attempt={attempt} />
        ))}
        {visible.map((entry) => (
          <PastSession key={`${entry.provider}-${entry.nativeId}`} entry={entry} onOpen={() => attempt(openHistory(entry))} />
        ))}
      </ul>
      {history.length > SHORT_LIST && (
        <button className="link project-more" onClick={() => setExpanded(!expanded)}>
          {expanded ? 'Mostrar menos' : `Mostrar mais ${history.length - SHORT_LIST}`}
        </button>
      )}
      {failed.length > 0 && <p className="hint">Histórico indisponível: {failed.map((id) => PROVIDERS[id].name).join(', ')}</p>}
    </section>
  );
}

function OpenSession({ session, attempt }: { session: SessionSnapshot; attempt: (action: Promise<void>) => void }) {
  const { view, show, closeSession } = useApp();
  const status = sessionStatus(session);
  const active = view.screen === 'session' && view.id === session.id;
  return (
    <li data-active={active || undefined}>
      <button className="session-link" aria-current={active} onClick={() => show({ screen: 'session', id: session.id })}>
        <span className="status-dot" data-status={status} role="img" aria-label={STATUS_LABEL[status]} />
        <span className="session-name">{session.title}</span>
        {session.worktree && <GitBranch size={13} aria-label="Em uma cópia" />}
        <b data-provider={session.provider}>{PROVIDERS[session.provider].name}</b>
      </button>
      <button className="icon-button" aria-label={`Fechar ${session.title}`} onClick={() => attempt(closeSession(session.id))}>
        <X size={14} />
      </button>
    </li>
  );
}

function PastSession({ entry, onOpen }: { entry: HistoryEntry; onOpen: () => void }) {
  return (
    <li>
      <button className="session-link" data-past onClick={onOpen} title={`${PROVIDERS[entry.provider].name}, ${formatAgo(entry.updatedAt)}`}>
        <span className="session-name">{entry.title}</span>
        <b data-provider={entry.provider}>{PROVIDERS[entry.provider].name}</b>
      </button>
    </li>
  );
}
