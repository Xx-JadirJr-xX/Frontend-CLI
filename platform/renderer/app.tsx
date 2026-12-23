import { StrictMode, useEffect, type ComponentType } from 'react';
import { createRoot } from 'react-dom/client';
import { tell } from './notices';
import { followSettings, useSettings } from './settings/useSettings';
import { ErrorBoundary } from './shell/ErrorBoundary';
import { Toast } from './shell/Toast';

function App({ Screen }: { Screen: ComponentType }) {
  const { textSize, codeSize } = useSettings();
  useEffect(() => {
    const { style } = document.documentElement;
    style.setProperty('--text-size', `${textSize}px`);
    style.setProperty('--code-size', `${codeSize}px`);
  }, [textSize, codeSize]);
  return (
    <>
      <ErrorBoundary>
        <Screen />
      </ErrorBoundary>
      <Toast />
    </>
  );
}

/**
 * Puts an app on the page. `Screen` fills the window and begins with a `ToolFrame`. `start` runs
 * once before anything is drawn, to load what the first screen needs.
 */
export function renderApp(Screen: ComponentType, start?: () => Promise<void>): void {
  const ready = async () => {
    await followSettings();
    await start?.();
  };
  // Until this is drawn, the page shows the splash that is part of index.html.
  void ready()
    .catch((error: unknown) => {
      console.error(error);
      tell('O programa não iniciou por completo. Reabra-o se algo estiver faltando.', 'error');
    })
    .finally(() =>
      createRoot(document.getElementById('root')!).render(
        <StrictMode>
          <App Screen={Screen} />
        </StrictMode>,
      ),
    );
}
