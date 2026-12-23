import { runApp } from '@platform/main/app/run';
import icon from '../../assets/icon.png?asset';
import { startDesignerReview } from './start';

runApp({ id: 'designer-review', name: 'Designer Review', version: __VERSION__, folder: __dirname, icon, start: startDesignerReview });
