import '@platform/renderer/styles/index.css';
import './home/home.css';
import { renderApp } from '@platform/renderer/app';
import { Home } from './home/Home';
import { followTools } from './home/useTools';

renderApp(Home, followTools);
