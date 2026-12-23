import { runApp } from '@platform/main/app/run';
import icon from '../../assets/icon.png?asset';
import { allowMediaScheme } from './media/protocol';
import { startVideo } from './start';

allowMediaScheme();
runApp({ id: 'video', name: 'Vídeo', version: __VERSION__, folder: __dirname, icon, start: startVideo });
