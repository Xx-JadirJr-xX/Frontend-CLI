import type { Activity } from '@platform/shared/ipc';
import { sessionStatus, type SessionSnapshot } from '@platform/shared/session';
import { useActivity } from '@platform/renderer/useActivity';
import { BackgroundSettings } from '@platform/renderer/settings/BackgroundSettings';
import { Blocks, Cable, GitBranch, MessagesSquare, PanelLeft, Settings } from 'lucide-react';
import { useEffect, useRef, type CSSProperties } from 'react';
import { PROVIDER_IDS, isReady } from '@platform/shared/provider';
import { EnvironmentScreen } from '@platform/renderer/agents/EnvironmentScreen';
import { ExtensionsScreen } from './extensions/ExtensionsScreen';
import { GitScreen } from './git/GitScreen';
import { useChosenFolder } from './choices';
import { NewSessionScreen } from './NewSessionScreen';
import { Sidebar } from './Sidebar';
import { SettingsScreen } from '@platform/renderer/settings/SettingsScreen';
import { ConversationSearch } from './shell/ConversationSearch';
import { useLayout } from './shell/layout';
import { Splitter } from '@platform/renderer/shell/Splitter';
import { StatusBar } from './shell/StatusBar';
import { QuickOpen } from './shell/QuickOpen';
import { useCommands } from './shell/useCommands';
import { usePalette } from '@platform/renderer/palette/usePalette';
import { pendingPlace, type Place } from '@platform/renderer/shell/Rail';
import { ToolFrame } from '@platform/renderer/shell/ToolFrame';
import { useSettings } from '@platform/renderer/settings/useSettings';
import { Logo } from './Logo';
import { useStored } from '@platform/renderer/shell/useStored';
import { SessionScreen } from './session/SessionScreen';
import { useApp, type View } from './store';
import { useEnvironment } from '@platform/renderer/agents/useEnvironment';
import { WelcomeScreen } from './welcome/WelcomeScreen';

const SIDEBAR_WIDTH = 264;

function activityOf(sessions: Record<string, SessionSnapshot>): Activity | null {
  const all = Object.values(sessions).map(sessionStatus);
  const waiting = all.filter((status) => status === 'waiting').length;
  const running = all.filter((status) => status === 'running').length;
  if (waiting) return { text: waiting === 1 ? '1 conversa espera você' : `${waiting} conversas esperam você`, tone: 'warn' };
  if (running) return { text: running === 1 ? '1 conversa trabalhando' : `${running} conversas trabalhando`, tone: 'info' };
  return null;
}

/** The conversation may have been closed in the meantime. */
const stillOpen = (view: View, sessions: Record<string, SessionSnapshot>): View => (view.screen === 'session' && !sessions[view.id] ? { screen: 'new' } : view);

export function IaDesktop() {
  const { sidebar, toggle } = useLayout();
  const [width, setWidth] = useStored('sidebar', SIDEBAR_WIDTH);
  const environment = useEnvironment();
  const view = useApp((state) => state.view);
  const show = useApp((state) => state.show);
  const sessions = useApp((state) => state.sessions);
  const pair = useApp((state) => state.pair);
  const projects = useApp((state) => state.projects);
  const welcomed = useSettings((state) => state.welcomed);
  const chosenFolder = useChosenFolder();
  const greeted = useRef(false);

  // With no CLI ready there is nothing to start, so the first screen explains what is missing.
  useEffect(() => {
    if (environment.checking || greeted.current || !welcomed) return;
    greeted.current = true;
    // Unless the user has gone somewhere else in the meantime.
    const untouched = useApp.getState().view.screen === 'new';
    if (untouched && !PROVIDER_IDS.some((id) => isReady(environment.statuses[id]))) show({ screen: 'environment' });
  }, [environment.checking, environment.statuses, show, welcomed]);

  useActivity(activityOf(sessions));
  const commands = useCommands();
  const palette = usePalette((state) => state.mode);

  const session = view.screen === 'session' ? sessions[view.id] : undefined;
  const at = session && pair ? pair.indexOf(session.id) : -1;
  const other = at >= 0 ? sessions[pair![1 - at]!] : undefined;
  const beside = other ? { session: other, side: at === 0 ? ('right' as const) : ('left' as const) } : null;

  /** Where the user was before looking at something else. */
  const conversation = useRef(view);
  if (view.screen === 'session' || view.screen === 'new') conversation.current = view;
  const inConversation = conversation.current === view;
  const cwd = session?.cwd ?? (view.screen === 'git' ? view.cwd : (chosenFolder ?? projects[0]?.path));
  const pending = PROVIDER_IDS.filter((id) => environment.statuses[id] && !isReady(environment.statuses[id])).length;
  const places: Place[] = [
    { id: 'conversations', label: 'Conversas', icon: MessagesSquare, isCurrent: inConversation, run: () => (inConversation ? toggle('sidebar') : show(stillOpen(conversation.current, sessions))) },
    ...(cwd ? [{ id: 'git', label: 'Git do projeto', icon: GitBranch, isCurrent: view.screen === 'git', run: () => show({ screen: 'git', cwd }) }] : []),
    { id: 'extensions', label: 'Extensões', icon: Blocks, isCurrent: view.screen === 'extensions', run: () => show({ screen: 'extensions' }) },
    { id: 'environment', label: 'Ambiente', icon: Cable, isCurrent: view.screen === 'environment', waiting: pendingPlace(pending), atEnd: true, run: () => show({ screen: 'environment' }) },
    { id: 'settings', label: 'Configurações', icon: Settings, isCurrent: view.screen === 'settings', shortcut: 'Ctrl+,', atEnd: true, run: () => show({ screen: 'settings' }) },
  ];
  return (
    <ToolFrame
      name={
        <>
          <Logo size={18} /> IA Desktop
        </>
      }
      commands={commands}
      searchLabel="Buscar comandos e conversas"
      plain={!welcomed}
      places={places}
      status={<StatusBar />}
      actions={
        <button className="icon-button" aria-label="Barra lateral" aria-pressed={sidebar} title="Barra lateral" onClick={() => toggle('sidebar')}>
          <PanelLeft size={16} />
        </button>
      }
    >
      {palette === 'conversations' && <ConversationSearch />}
      {palette === 'files' && session && <QuickOpen cwd={session.cwd} />}
      {!welcomed ? (
        <div className="shell">
          <WelcomeScreen {...environment} />
        </div>
      ) : (
        <div className="shell" style={{ '--sidebar': sidebar ? `${width}px` : '0px' } as CSSProperties} data-sidebar={sidebar || undefined}>
          {sidebar && (
            <>
              <Sidebar />
              <Splitter label="Largura da barra lateral" side="left" keep={520} min={200} max={480} value={width} onChange={setWidth} onReset={() => setWidth(SIDEBAR_WIDTH)} />
            </>
          )}
          {session ? (
            <SessionScreen session={session} beside={beside} statuses={environment.statuses} />
          ) : view.screen === 'git' ? (
            <GitScreen key={view.cwd} cwd={view.cwd} statuses={environment.statuses} />
          ) : view.screen === 'environment' ? (
            <EnvironmentScreen {...environment} />
          ) : view.screen === 'extensions' ? (
            <ExtensionsScreen statuses={environment.statuses} />
          ) : view.screen === 'settings' ? (
            <SettingsScreen statuses={environment.statuses}>
              <BackgroundSettings name="IA Desktop" />
            </SettingsScreen>
          ) : (
            <NewSessionScreen statuses={environment.statuses} />
          )}
        </div>
      )}
    </ToolFrame>
  );
}
