import { createAgents } from '@platform/main/agents';
import { runApp } from '@platform/main/app/run';
import icon from '../../assets/icon.png?asset';
import { startPrReviewer } from './start';

runApp({ id: 'pr-reviewer', name: 'Revisor de PR', version: __VERSION__, folder: __dirname, icon, agents: createAgents, start: startPrReviewer });
