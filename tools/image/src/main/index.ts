import { runApp } from '@platform/main/app/run';
import icon from '../../assets/icon.png?asset';
import { startImage } from './start';

runApp({ id: 'image', name: 'Imagem', version: __VERSION__, folder: __dirname, icon, start: startImage });
