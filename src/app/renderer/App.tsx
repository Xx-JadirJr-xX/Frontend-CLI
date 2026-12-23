import { useEffect } from 'react';
import { openTool, useNavigation } from '@platform/renderer/navigation';
import { useSettings } from '@platform/renderer/settings/useSettings';
import { ErrorBoundary } from '@platform/renderer/shell/ErrorBoundary';
import { Toast } from '@platform/renderer/shell/Toast';
import { Home } from './home/Home';
import { RENDERER_TOOLS } from './tools';

/** The workstation: the start screen or the tool that is open, and what is common to both. */
export function App() {
  const tool = useNavigation((state) => state.tool);
  const { textSize, codeSize } = useSettings();
  useEffect(() => {
    const { style } = document.documentElement;
    style.setProperty('--text-size', `${textSize}px`);
    style.setProperty('--code-size', `${codeSize}px`);
  }, [textSize, codeSize]);

  const Screen = (tool && RENDERER_TOOLS[tool]?.Screen) || Home;
  return (
    <>
      <ErrorBoundary key={tool ?? 'home'} {...(tool && { onLeave: () => openTool(null) })}>
        <Screen />
      </ErrorBoundary>
      <Toast />
    </>
  );
}
