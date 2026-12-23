import { Activity, useEffect } from 'react';
import { openTool, useNavigation } from '@platform/renderer/navigation';
import { useSettings } from '@platform/renderer/settings/useSettings';
import { ErrorBoundary } from '@platform/renderer/shell/ErrorBoundary';
import { Toast } from '@platform/renderer/shell/Toast';
import { Home } from './home/Home';
import { RENDERER_TOOLS } from './tools';

/** The workstation: the start screen, the tools that were opened, and what is common to all. */
export function App() {
  const { tool, opened } = useNavigation();
  const { textSize, codeSize } = useSettings();
  useEffect(() => {
    const { style } = document.documentElement;
    style.setProperty('--text-size', `${textSize}px`);
    style.setProperty('--code-size', `${codeSize}px`);
  }, [textSize, codeSize]);

  return (
    <>
      {opened.map((id) => {
        const Screen = RENDERER_TOOLS[id]?.Screen;
        // Hidden, a tool keeps what is half written, but its shortcuts and other effects are off.
        return (
          Screen && (
            <Activity key={id} mode={id === tool ? 'visible' : 'hidden'}>
              <ErrorBoundary onLeave={() => openTool(null)}>
                <Screen />
              </ErrorBoundary>
            </Activity>
          )
        );
      })}
      {tool === null && (
        <ErrorBoundary>
          <Home />
        </ErrorBoundary>
      )}
      <Toast />
    </>
  );
}
