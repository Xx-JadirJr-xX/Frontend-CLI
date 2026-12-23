import '@platform/renderer/styles/index.css';
import './styles/index.css';
import { renderApp } from '@platform/renderer/app';
import { startEditor } from './editor/store';
import { startState } from './state';
import { Video } from './Video';

renderApp(Video, async () => {
  startEditor();
  await startState();
});
