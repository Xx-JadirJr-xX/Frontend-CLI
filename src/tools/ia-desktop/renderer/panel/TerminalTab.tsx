import '@xterm/xterm/css/xterm.css';
import { useEffect, useRef, useState } from 'react';
import { focusAsked } from '../shell/focusRequest';
import { errorText } from '@platform/renderer/ui/format';
import { openTerminal } from './terminals';

export function TerminalTab({ sessionId, cwd }: { sessionId: string; cwd: string }) {
  const container = useRef<HTMLDivElement>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    setError(null);
    const { terminal, fit, element } = openTerminal(sessionId, cwd, (reason) => setError(errorText(reason)));
    container.current!.append(element);
    if (!terminal.element) terminal.open(element);
    const observer = new ResizeObserver(() => fit.fit());
    observer.observe(container.current!);
    if (focusAsked('terminal')) terminal.focus();
    return () => {
      observer.disconnect();
      element.remove();
    };
  }, [sessionId, cwd]);
  return (
    <>
      {error && <p className="error panel-note">{error}</p>}
      <div className="terminal-pane" ref={container} />
    </>
  );
}
