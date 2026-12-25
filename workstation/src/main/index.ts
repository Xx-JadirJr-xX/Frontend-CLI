import { app } from 'electron';
import { createAgents } from '@platform/main/agents';
import { runApp } from '@platform/main/app/run';
import { PRODUCT_NAME } from '@platform/shared/product';
import { TOOL_IDS } from '@platform/shared/tools';
import { mainOf, startTools } from './tools';
import icon from '../../../build/icon.png?asset';

/**
 * This program is the workstation and also what runs each tool, which then does not have to bring a
 * whole Electron of its own. A tool is a complete app: from here on, its main file does everything.
 */
const tool = app.commandLine.getSwitchValue('tool');
const known = TOOL_IDS.find((id) => id === tool);
if (!tool) runApp({ id: 'workstation', name: PRODUCT_NAME, version: app.getVersion(), folder: __dirname, icon, agents: createAgents, start: startTools });
// A path known only now, and outside of this program.
else if (known) module.require(mainOf(known));
else app.quit();
