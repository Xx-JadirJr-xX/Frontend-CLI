import { createAgents } from '@platform/main/agents';
import { runApp } from '@platform/main/app/run';
import icon from '../../assets/icon.png?asset';
import { startIaDesktop } from './start';

runApp({ id: 'ia-desktop', name: 'IA Desktop', version: __VERSION__, folder: __dirname, icon, agents: createAgents, background: true, webview: true, start: startIaDesktop });
