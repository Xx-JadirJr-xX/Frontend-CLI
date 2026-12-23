import '@platform/renderer/styles/index.css';
import './ai-compare.css';
import { renderApp } from '@platform/renderer/app';
import { AiCompare } from './AiCompare';
import { startApp } from './store';

renderApp(AiCompare, startApp);
