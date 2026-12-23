import { useEffect, useRef } from 'react';
import { PROVIDER_IDS, isReady } from '@shared/provider';
import { EnvironmentScreen } from './EnvironmentScreen';
import { GitScreen } from './git/GitScreen';
import { NewSessionScreen } from './NewSessionScreen';
import { Sidebar } from './Sidebar';
import { SettingsScreen } from './settings/SettingsScreen';
import { TitleBar } from './shell/TitleBar';
import { SessionScreen } from './session/SessionScreen';
import { useApp } from './store';
import { useEnvironment } from './useEnvironment';

export function App() {
  const environment = useEnvironment();
  const view = useApp((state) => state.view);
  const show = useApp((state) => state.show);
  const sessions = useApp((state) => state.sessions);
  const { textSize, codeSize } = useApp((state) => state.settings);
  const greeted = useRef(false);

  useEffect(() => {
    const { style } = document.documentElement;
    style.setProperty('--text-size', `${textSize}px`);
    style.setProperty('--code-size', `${codeSize}px`);
  }, [textSize, codeSize]);

  // With no CLI ready there is nothing to start, so the first screen explains what is missing.
  useEffect(() => {
    if (environment.checking || greeted.current) return;
    greeted.current = true;
    // Unless the user has gone somewhere else in the meantime.
    const untouched = useApp.getState().view.screen === 'new';
    if (untouched && !PROVIDER_IDS.some((id) => isReady(environment.statuses[id]))) show({ screen: 'environment' });
  }, [environment.checking, environment.statuses, show]);

  const session = view.screen === 'session' ? sessions[view.id] : undefined;
  return (
    <div className="app">
      <TitleBar />
      <div className="shell">
        <Sidebar statuses={environment.statuses} />
        {session ? (
          <SessionScreen key={session.id} session={session} statuses={environment.statuses} />
        ) : view.screen === 'git' ? (
          <GitScreen key={view.cwd} cwd={view.cwd} statuses={environment.statuses} />
        ) : view.screen === 'environment' ? (
          <EnvironmentScreen {...environment} />
        ) : view.screen === 'settings' ? (
          <SettingsScreen statuses={environment.statuses} />
        ) : (
          <NewSessionScreen statuses={environment.statuses} />
        )}
      </div>
    </div>
  );
}
