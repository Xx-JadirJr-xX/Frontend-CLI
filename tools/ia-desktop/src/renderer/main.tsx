import '@platform/renderer/styles/index.css';
import './styles/index.css';
import { renderApp } from '@platform/renderer/app';
import { IaDesktop } from './IaDesktop';
import { connect } from './store';

renderApp(IaDesktop, connect);
