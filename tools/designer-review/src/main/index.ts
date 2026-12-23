import { protocol } from 'electron';
import { createAgents } from '@platform/main/agents';
import { runApp } from '@platform/main/app/run';
import icon from '../../assets/icon.png?asset';
import { SCHEME } from './reference/serve';
import { startDesignerReview } from './start';

// Has to be said before the program is ready. Makes the address of a prototype work like the one of a site.
protocol.registerSchemesAsPrivileged([{ scheme: SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true } }]);

runApp({ id: 'designer-review', name: 'Designer Review', version: __VERSION__, folder: __dirname, icon, agents: createAgents, start: startDesignerReview });
