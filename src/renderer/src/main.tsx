import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { connect } from './store';
import './styles/base.css';
import './styles/shell.css';
import './styles/environment.css';
import './styles/session.css';
import './styles/panel.css';

void connect();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
