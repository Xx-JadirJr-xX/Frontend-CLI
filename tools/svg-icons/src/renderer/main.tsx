import '@platform/renderer/styles/index.css';
import './svg-icons.css';
import { renderApp } from '@platform/renderer/app';
import { start } from './store';
import { SvgIcons } from './SvgIcons';

renderApp(SvgIcons, start);
