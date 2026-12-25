import { useState } from 'react';
import { attempt } from '@platform/renderer/notices';
import type { Activity } from '@platform/shared/ipc';
import { TOOL_IDS, TOOLS, type ToolId } from '@platform/shared/tools';
import { ToolIcon } from './ToolIcon';
import { useTools } from './useTools';

export function ToolList() {
  const running = useTools((state) => state.running);
  return (
    <main className="page catalog">
      <header className="page-head">
        <h1>Ferramentas</h1>
        <span className="catalog-version">Versão {__VERSION__}</span>
      </header>
      <ul>
        {TOOL_IDS.map((id) => (
          <Tool key={id} id={id} running={running[id]} />
        ))}
      </ul>
    </main>
  );
}

/** `running` is undefined while the tool is closed. */
function Tool({ id, running }: { id: ToolId; running: Activity | null | undefined }) {
  const { name, summary } = TOOLS[id];
  const [opening, setOpening] = useState(false);
  const open = () => {
    setOpening(true);
    // The first time in the portable version, this waits for the copy that runs the tools.
    attempt(window.app.openTool(id).finally(() => setOpening(false)));
  };
  return (
    <li>
      <ToolIcon id={id} />
      <div className="catalog-tool">
        <h2>{name}</h2>
        <p>{summary}</p>
        {running !== undefined && (
          <p className="catalog-activity" data-tone={running?.tone}>
            {running?.text ?? 'Aberta'}
          </p>
        )}
      </div>
      <button className="button" aria-label={`Abrir ${name}`} disabled={opening} onClick={open}>
        {opening ? 'Abrindo…' : running !== undefined ? 'Mostrar' : 'Abrir'}
      </button>
    </li>
  );
}
