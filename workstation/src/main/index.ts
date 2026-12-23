import { join } from 'node:path';
import { app, dialog } from 'electron';
import { createAgents } from '@platform/main/agents';
import { choosePlaces } from '@platform/main/app/places';
import { openWorkstation } from '@platform/main/app/programs';
import { runApp } from '@platform/main/app/run';
import { PRODUCT_NAME } from '@platform/shared/product';
import { toolId } from './catalog';
import { Installer } from './installer';
import { localTool, startTools } from './tools';
import icon from '../../../build/icon.png?asset';

/**
 * This program is the workstation and also what runs each tool, which then does not have to bring a
 * whole Electron of its own. A tool is a complete app: from here on, its main file does everything.
 */
async function runTool(id: string): Promise<void> {
  const { root } = choosePlaces(id);
  const path = localTool(id) ?? (await new Installer(root).find(id))?.path;
  if (path) {
    // A path known only now, and outside of this program.
    module.require(join(path, 'main', 'index.js'));
    return;
  }
  // Opened from the taskbar after having been removed.
  await app.whenReady();
  await dialog.showMessageBox({ type: 'info', message: 'Esta ferramenta não está instalada.', detail: `Você pode baixá-la na ${PRODUCT_NAME}.` });
  openWorkstation();
  app.quit();
}

const tool = app.commandLine.getSwitchValue('tool');
if (!tool) runApp({ id: 'workstation', name: PRODUCT_NAME, version: app.getVersion(), folder: __dirname, icon, agents: createAgents, start: startTools });
else if (toolId.safeParse(tool).success) void runTool(tool);
else app.quit();
