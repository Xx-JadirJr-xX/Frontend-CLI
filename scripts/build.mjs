// Builds everything, or only what is named: npm run build -- ia-desktop
import { build, chosenApps, pool, report } from './apps.mjs';

report(await pool(chosenApps().map((name) => () => build(name).then((result) => ({ name, ...result })))));
