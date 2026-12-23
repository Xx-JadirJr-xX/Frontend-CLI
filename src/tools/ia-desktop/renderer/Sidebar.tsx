import { Blocks, Cable, Folder, GitBranch, Pin, Plus, Search, Settings, X } from 'lucide-react';
import { useRef, useState } from 'react';
import { PROVIDER_IDS, PROVIDERS, isReady, type EnvStatus, type ProviderId } from '@platform/shared/provider';
import { sessionStatus, type SessionSnapshot, type SessionStatus } from '@platform/shared/session';
import type { ConversationChange, HistoryEntry, Project } from '@tools/ia-desktop/shared/workspace';
import { usePalette } from '@platform/renderer/palette/usePalette';
import { useApp } from './store';
import { Menu } from '@platform/renderer/ui/Menu';
import { errorText, folderName, formatAgo, samePath } from '@platform/renderer/ui/format';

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
  const { sessions, projects, view, show } = useApp();
  const openPalette = usePalette((state) => state.open);
  const [error, setError] = useState<string | null>(null);
  const pending = PROVIDER_IDS.filter((id) => statuses[id] && !isReady(statuses[id])).length;
  const attempt = (action: Promise<void>) => {
    setError(null);
    action.catch((reason: unknown) => setError(errorText(reason)));
  };
  return (
    <nav className="sidebar" aria-label="Conversas">
      <div className="sidebar-top">
        <button className="button" onClick={() => show({ screen: 'new' })}>
          <Plus size={15} aria-hidden /> Nova conversa
        </button>
        <button className="icon-button" aria-label="Buscar nas conversas" title="Buscar nas conversas (Ctrl+K)" onClick={() => openPalette('conversations')}>
          <Search size={15} />
        </button>
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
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
      <button className="sidebar-foot" aria-current={view.screen === 'extensions'} onClick={() => show({ screen: 'extensions' })}>
        <Blocks size={15} aria-hidden /> Extensões
      </button>
      <button className="sidebar-foot" aria-current={view.screen === 'settings'} onClick={() => show({ screen: 'settings' })}>
        <Settings size={15} aria-hidden /> Configurações
      </button>
    </nav>
  );
}

function ProjectGroup({ group, attempt }: { group: ReturnType<typeof groupByProject>[number]; attempt: (action: Promise<void>) => void }) {
  const { removeProject, view, show } = useApp();
  const [expanded, setExpanded] = useState(false);
  const [showArchived, setShowArchived] = useState(false);
  const { path, open, failed } = group;
  const archived = group.history.filter((entry) => entry.archived);
  const history = group.history.filter((entry) => !entry.archived);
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
          <PastSession key={`${entry.provider}-${entry.nativeId}`} entry={entry} attempt={attempt} />
        ))}
      </ul>
      {history.length > SHORT_LIST && (
        <button className="link project-more" onClick={() => setExpanded(!expanded)}>
          {expanded ? 'Mostrar menos' : `Mostrar mais ${history.length - SHORT_LIST}`}
        </button>
      )}
      {archived.length > 0 && (
        <button className="link project-more" aria-expanded={showArchived} onClick={() => setShowArchived(!showArchived)}>
          {showArchived ? 'Esconder arquivadas' : `Arquivadas (${archived.length})`}
        </button>
      )}
      {showArchived && (
        <ul>
          {archived.map((entry) => (
            <PastSession key={`${entry.provider}-${entry.nativeId}`} entry={entry} attempt={attempt} />
          ))}
        </ul>
      )}
      {failed.length > 0 && <p className="hint">Histórico indisponível: {failed.map((id) => PROVIDERS[id].name).join(', ')}</p>}
    </section>
  );
}

type Attempt = (action: Promise<void>) => void;

function OpenSession({ session, attempt }: { session: SessionSnapshot; attempt: Attempt }) {
  const { view, pair, show, showBeside, closeSession, updateConversation } = useApp();
  const [renaming, setRenaming] = useState(false);
  const { id, title, provider, nativeId } = session;
  const status = sessionStatus(session);
  const active = view.screen === 'session' && view.id === id;
  if (renaming) return <Rename title={title} onDone={(name) => (setRenaming(false), name && attempt(window.app.renameSession(id, name)))} />;
  const archive = async () => {
    await closeSession(id);
    if (nativeId) await updateConversation({ provider, nativeId }, { archived: true });
  };
  return (
    <li data-active={active || undefined} data-beside={(view.screen === 'session' && pair?.includes(view.id) && pair.includes(id) && !active) || undefined}>
      <button className="session-link" aria-current={active} onClick={() => show({ screen: 'session', id })}>
        <span className="status-dot" data-status={status} role="img" aria-label={STATUS_LABEL[status]} />
        <span className="session-name">{title}</span>
        {session.worktree && <GitBranch size={13} aria-label="Em uma cópia" />}
        <b data-provider={provider}>{PROVIDERS[provider].name}</b>
      </button>
      <Menu
        label={`Ações de ${title}`}
        items={[
          { label: 'Abrir ao lado', run: () => showBeside(id) },
          { label: 'Renomear', run: () => setRenaming(true) },
          ...(nativeId ? [{ label: 'Fechar e arquivar', run: () => attempt(archive()) }] : []),
        ]}
      />
      <button className="icon-button" aria-label={`Fechar ${title}`} onClick={() => attempt(closeSession(id))}>
        <X size={14} />
      </button>
    </li>
  );
}

function PastSession({ entry, attempt }: { entry: HistoryEntry; attempt: Attempt }) {
  const { openHistory, updateConversation } = useApp();
  const [renaming, setRenaming] = useState(false);
  const { provider, title, pinned, archived } = entry;
  const change = (values: ConversationChange) => attempt(updateConversation(entry, values));
  if (renaming) return <Rename title={title} onDone={(name) => (setRenaming(false), name && change({ title: name }))} />;
  return (
    <li>
      <button className="session-link" data-past onClick={() => attempt(openHistory(entry))} title={`${title}\n${PROVIDERS[provider].name}, ${formatAgo(entry.updatedAt)}`}>
        {pinned && <Pin size={12} aria-label="Fixada" />}
        <span className="session-name">{title}</span>
        <b data-provider={provider}>{PROVIDERS[provider].name}</b>
      </button>
      <Menu
        label={`Ações de ${title}`}
        items={[
          { label: 'Abrir ao lado', run: () => attempt(openHistory(entry, true)) },
          { label: 'Renomear', run: () => setRenaming(true) },
          { label: pinned ? 'Desafixar' : 'Fixar no topo', run: () => change({ pinned: !pinned }) },
          { label: archived ? 'Tirar do arquivo' : 'Arquivar', run: () => change({ archived: !archived }) },
        ]}
      />
    </li>
  );
}

/** Enter or leaving the field keeps the name. Escape gives up. */
function Rename({ title, onDone }: { title: string; onDone: (title: string | null) => void }) {
  const [value, setValue] = useState(title);
  const finished = useRef(false);
  const finish = (keep: boolean) => {
    // Removing the field also takes its focus away, which would finish twice.
    if (finished.current) return;
    finished.current = true;
    const name = value.trim();
    onDone(keep && name && name !== title ? name : null);
  };
  return (
    <li>
      <input
        autoFocus
        className="field"
        aria-label={`Novo nome de ${title}`}
        maxLength={200}
        value={value}
        onFocus={(event) => event.target.select()}
        onChange={(event) => setValue(event.target.value)}
        onBlur={() => finish(true)}
        onKeyDown={(event) => (event.key === 'Enter' ? finish(true) : event.key === 'Escape' && finish(false))}
      />
    </li>
  );
}
