import { existsSync, readFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { app } from 'electron';
import { launcherOf } from '@platform/main/app/agent-launcher';
import { TOOLS_SWITCH } from '@platform/main/app/places';
import { openTool } from '@platform/main/app/programs';
import type { AppHost, RunningApp } from '@platform/main/app/run';
import { readRunning } from '@platform/main/app/running';
import { PROVIDER_IDS } from '@platform/shared/provider';
import { TOOL_IDS, type ToolId } from '@platform/shared/tools';
import { z } from 'zod';
import { WORKSTATION_CHANNELS, type WorkstationApi, type WorkstationEvent } from '@tool/shared/ipc';
import { linkState, setLink } from './agent/clis';
import { writeLauncher } from './agent/launcher';
import { removeDownloads } from './downloads';
import { Runtime } from './runtime';

const known = z.enum(TOOL_IDS);
const provider = z.enum(PROVIDER_IDS);
const LOOK_EVERY = 1500;

/** They come inside this program. In development they are the ones built from the source code, or those of a test. */
const toolsFolder = () => (app.isPackaged ? join(process.resourcesPath, 'tools') : app.commandLine.getSwitchValue(TOOLS_SWITCH) || join(app.getAppPath(), '..', 'tools'));
export const mainOf = (id: ToolId) => join(toolsFolder(), id, 'out', 'main', 'index.js');

/** With what `scripts/after-pack.cjs` wrote: the tools of one package would otherwise run in the copy of another with the same version. */
const buildName = () => (app.isPackaged ? `${app.getVersion()}-${readFileSync(join(process.resourcesPath, 'build.txt'), 'utf8')}` : app.getVersion());

/** Opens the tools, and tells which ones are open. */
export function startTools({ root, broadcast, register }: AppHost): RunningApp {
  const runtime = new Runtime(root, buildName());

  /** What agents run to reach the tools. It has to be there after the workstation closes, as the tools have. */
  const makeLauncher = async () => {
    const executable = await runtime.find();
    // Inside the copy that stays, in the portable version.
    const resources = join(dirname(executable), 'resources');
    const [folder, tools] = app.isPackaged ? [join(resources, basename(app.getAppPath())), join(resources, 'tools')] : [app.getAppPath(), toolsFolder()];
    await writeLauncher(root, { executable, script: join(folder, 'out', 'main', 'agent.js'), args: ['--tools', tools, ...(app.isPackaged ? [] : ['--app', folder])] });
    return launcherOf(root);
  };

  let sent = '';
  const tell = () => {
    const running = readRunning(root);
    const text = JSON.stringify(running);
    if (text === sent) return;
    sent = text;
    broadcast<WorkstationEvent>({ type: 'tools', running });
  };
  // The tools come and go by themselves, each in its own process.
  const looking = setInterval(tell, LOOK_EVERY);

  register<WorkstationApi>(WORKSTATION_CHANNELS, {
    runningTools: async () => readRunning(root),
    async openTool(value) {
      const id = known.parse(value);
      if (!existsSync(mainOf(id))) throw new Error(app.isPackaged ? 'Faltam arquivos desta ferramenta. O antivírus pode tê-los removido. Baixe a Dev Workstation de novo.' : `Esta ferramenta ainda não foi compilada. Rode: npm run build -- ${id}`);
      openTool(id, await runtime.find());
    },
    agentLink: (value) => linkState(provider.parse(value), launcherOf(root)),
    async setAgentLink(value, wanted) {
      const [id, on] = [provider.parse(value), z.boolean().parse(wanted)];
      await setLink(id, on ? await makeLauncher() : launcherOf(root), on);
      return linkState(id, launcherOf(root));
    },
  });
  // An update may have moved what the launcher runs. In the portable version this also makes the copy, ready by the time the user opens a tool.
  void makeLauncher()
    .catch((error: unknown) => console.error('launcher', error))
    .then(() => runtime.tidy());
  if (app.isPackaged) void removeDownloads(root);

  return {
    async dispose() {
      clearInterval(looking);
    },
  };
}
