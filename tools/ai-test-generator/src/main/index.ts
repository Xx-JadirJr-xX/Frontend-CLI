import { runApp } from '@platform/main/app/run';
import icon from '../../assets/icon.png?asset';
import { startAiTestGenerator } from './start';

runApp({ id: 'ai-test-generator', name: 'AI Test Generator', version: __VERSION__, folder: __dirname, icon, start: startAiTestGenerator });
