import { useEffect, useRef } from 'react';
import { PROVIDER_IDS, isReady } from '@shared/provider';
import { EnvironmentScreen } from './EnvironmentScreen';
import { GitScreen } from './git/GitScreen';
import { NewSessionScreen } from './NewSessionScreen';
import { Sidebar } from './Sidebar';
import { TitleBar } from './shell/TitleBar';
import { SessionScreen } from './session/SessionScreen';
import { useApp } from './store';
import { useEnvironment } from './useEnvironment';

export function App() {
  const environment = useEnvironment();
  const view = useApp((state) => state.view);
  const show = useApp((state) => state.show);
  const sessions = useApp((state) => state.sessions);
  const greeted = useRef(false);

  // With no CLI ready there is nothing to start, so the first screen explains what is missing.
  useEffect(() => {
    if (environment.checking || greeted.current) return;
    greeted.current = true;
    if (!PROVIDER_IDS.some((id) => isReady(environment.statuses[id]))) show({ screen: 'environment' });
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
        ) : (
          <NewSessionScreen statuses={environment.statuses} />
        )}
      </div>
    </div>
  );
}
