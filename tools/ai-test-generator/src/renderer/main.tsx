import '@platform/renderer/styles/index.css';
import './ai-test-generator.css';
import { renderApp } from '@platform/renderer/app';
import { AiTestGenerator } from './AiTestGenerator';
import { start } from './state';

renderApp(AiTestGenerator, start);
