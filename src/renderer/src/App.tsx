import { useEffect, useRef, type CSSProperties } from 'react';
import { PROVIDER_IDS, isReady } from '@shared/provider';
import { EnvironmentScreen } from './EnvironmentScreen';
import { ExtensionsScreen } from './extensions/ExtensionsScreen';
import { GitScreen } from './git/GitScreen';
import { NewSessionScreen } from './NewSessionScreen';
import { Sidebar } from './Sidebar';
import { SettingsScreen } from './settings/SettingsScreen';
import { ConversationSearch } from './shell/ConversationSearch';
import { useLayout } from './shell/layout';
import { Toast } from './shell/Toast';
import { Splitter } from './shell/Splitter';
import { StatusBar } from './shell/StatusBar';
import { TitleBar } from './shell/TitleBar';
import { CommandPalette } from './shell/Palette';
import { QuickOpen } from './shell/QuickOpen';
import { matchesShortcut } from './shell/shortcuts';
import { useCommands } from './shell/useCommands';
import { usePalette } from './shell/usePalette';
import { useStored } from './shell/useStored';
import { SessionScreen } from './session/SessionScreen';
import { useApp } from './store';
import { useEnvironment } from './useEnvironment';
import { WelcomeScreen } from './welcome/WelcomeScreen';

const SIDEBAR_WIDTH = 264;

export function App() {
  const sidebar = useLayout((state) => state.sidebar);
  const [width, setWidth] = useStored('sidebar', SIDEBAR_WIDTH);
  const environment = useEnvironment();
  const view = useApp((state) => state.view);
  const show = useApp((state) => state.show);
  const sessions = useApp((state) => state.sessions);
  const pair = useApp((state) => state.pair);
  const { textSize, codeSize, welcomed } = useApp((state) => state.settings);
  const greeted = useRef(false);

  useEffect(() => {
    const { style } = document.documentElement;
    style.setProperty('--text-size', `${textSize}px`);
    style.setProperty('--code-size', `${codeSize}px`);
  }, [textSize, codeSize]);

  // With no CLI ready there is nothing to start, so the first screen explains what is missing.
  useEffect(() => {
    if (environment.checking || greeted.current || !welcomed) return;
    greeted.current = true;
    // Unless the user has gone somewhere else in the meantime.
    const untouched = useApp.getState().view.screen === 'new';
    if (untouched && !PROVIDER_IDS.some((id) => isReady(environment.statuses[id]))) show({ screen: 'environment' });
  }, [environment.checking, environment.statuses, show, welcomed]);

  const commands = useCommands();
  const palette = usePalette((state) => state.mode);
  const latest = useRef(commands);
  latest.current = welcomed ? commands : [];
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const command = latest.current.find(({ shortcut }) => shortcut && matchesShortcut(event, shortcut));
      if (!command) return;
      const target = event.target instanceof Element ? event.target : null;
      if (target?.closest('.xterm') && !command.everywhere) return;
      // The user is choosing a key combination in the settings.
      if (target?.closest('[data-recording]')) return;
      // A question on the screen comes first.
      if (document.querySelector('dialog[open]')) return;
      event.preventDefault();
      event.stopPropagation();
      command.run();
    };
    // Before the fields and the terminal, which would type the key.
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, []);

  const session = view.screen === 'session' ? sessions[view.id] : undefined;
  const at = session && pair ? pair.indexOf(session.id) : -1;
  const other = at >= 0 ? sessions[pair![1 - at]!] : undefined;
  const beside = other ? { session: other, side: at === 0 ? ('right' as const) : ('left' as const) } : null;
  return (
    <div className="app">
      <TitleBar plain={!welcomed} />
      {palette === 'commands' && <CommandPalette commands={commands} />}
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
              <Sidebar statuses={environment.statuses} />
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
            <SettingsScreen statuses={environment.statuses} />
          ) : (
            <NewSessionScreen statuses={environment.statuses} />
          )}
        </div>
      )}
      {welcomed && <StatusBar />}
      <Toast />
    </div>
  );
}
