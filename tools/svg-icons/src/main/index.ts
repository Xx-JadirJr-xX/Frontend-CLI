import { runApp } from '@platform/main/app/run';
import icon from '../../assets/icon.png?asset';
import { startSvgIcons } from './start';

runApp({ id: 'svg-icons', name: 'SVG e ícones', version: __VERSION__, folder: __dirname, icon, start: startSvgIcons });
