import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { ErrorBoundary } from './shell/ErrorBoundary';
import { connect } from './store';
import './styles/base.css';
import './styles/shell.css';
import './styles/environment.css';
import './styles/session.css';
import './styles/panel.css';
import './styles/git.css';
import './styles/settings.css';
import './styles/code.css';
import './styles/palette.css';
import './styles/welcome.css';

// Until this is drawn, the page shows the splash that is part of index.html.
void connect().finally(() =>
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <ErrorBoundary>
        <App />
      </ErrorBoundary>
    </StrictMode>,
  ),
);
