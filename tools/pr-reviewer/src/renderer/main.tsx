import '@platform/renderer/styles/index.css';
import './pr-reviewer.css';
import { renderApp } from '@platform/renderer/app';
import { PrReviewer } from './PrReviewer';
import { follow } from './store';

follow();
renderApp(PrReviewer);
