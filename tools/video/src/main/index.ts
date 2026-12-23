import { runApp } from '@platform/main/app/run';
import icon from '../../assets/icon.png?asset';
import { startVideo } from './start';

runApp({ id: 'video', name: 'Vídeo', version: __VERSION__, folder: __dirname, icon, start: startVideo });
