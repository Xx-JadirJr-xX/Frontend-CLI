import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@platform/renderer/styles/index.css';
import '@tools/ia-desktop/renderer/styles/index.css';
import './home/home.css';
import { restoreTool } from '@platform/renderer/navigation';
import { tell } from '@platform/renderer/notices';
import { followSettings } from '@platform/renderer/settings/useSettings';
import { App } from './App';
import { RENDERER_TOOLS } from './tools';

/** One tool that cannot start does not keep the others from working. */
async function start(): Promise<void> {
  await followSettings();
  restoreTool();
  const results = await Promise.allSettled(Object.values(RENDERER_TOOLS).map((tool) => tool.start?.()));
  if (results.some(({ status }) => status === 'rejected')) tell('Uma das ferramentas não iniciou por completo. Reabra o programa se algo estiver faltando.', 'error');
}

// Until this is drawn, the page shows the splash that is part of index.html.
void start().finally(() =>
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  ),
);
