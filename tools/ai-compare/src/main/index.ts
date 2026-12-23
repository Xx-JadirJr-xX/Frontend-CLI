import { createAgents } from '@platform/main/agents';
import { runApp } from '@platform/main/app/run';
import icon from '../../assets/icon.png?asset';
import { startAiCompare } from './start';

runApp({ id: 'ai-compare', name: 'AI Compare', version: __VERSION__, folder: __dirname, icon, agents: createAgents, start: startAiCompare });
