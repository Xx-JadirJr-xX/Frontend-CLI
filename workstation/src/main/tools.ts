import { existsSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { app } from 'electron';
import { launcherOf } from '@platform/main/app/agent-launcher';
import { CATALOG_SWITCH } from '@platform/main/app/places';
import { openTool } from '@platform/main/app/programs';
import type { AppHost, RunningApp } from '@platform/main/app/run';
import { readRunning } from '@platform/main/app/running';
import { compareVersions } from '@platform/shared/package';
import { PROVIDER_IDS } from '@platform/shared/provider';
import { TOOL_IDS, type ToolId } from '@platform/shared/tools';
import { z } from 'zod';
import { WORKSTATION_CHANNELS, type ToolList, type ToolState, type WorkstationApi, type WorkstationEvent } from '@tool/shared/ipc';
import { linkState, setLink } from './agent/clis';
import { writeLauncher } from './agent/launcher';
import { catalogAddress, CatalogClient } from './catalog';
import { Installer } from './installer';
import { isPortable, Runtime } from './runtime';

const known = z.enum(TOOL_IDS);
const provider = z.enum(PROVIDER_IDS);
const LOOK_EVERY = 1500;

/** In development the tools built from the source code count as installed. Not when a catalogue was given, to test it. */
export function localTool(id: string): string | null {
  if (app.isPackaged || app.commandLine.hasSwitch(CATALOG_SWITCH)) return null;
  const path = join(app.getAppPath(), '..', 'tools', id, 'out');
  return existsSync(join(path, 'main', 'index.js')) ? path : null;
}

/** Lists, installs and opens the tools. */
export function startTools({ root, broadcast, register }: AppHost): RunningApp {
  const catalog = new CatalogClient(catalogAddress(app.commandLine.getSwitchValue(CATALOG_SWITCH)), join(root, 'tools', 'catalog.json'));
  const installer = new Installer(root);
  const downloads = new Map<ToolId, { progress: number; abort: AbortController }>();
  const runtime = new Runtime(root, app.getVersion());
  const isRunning = (id: string) => id in readRunning(root);
  /** What an update left behind, except what is on its way now. */
  const tidy = () => installer.tidy((id) => isRunning(id) || downloads.has(id as ToolId), (name) => [...downloads.keys()].some((id) => name.startsWith(`${id}-`)));

  /** What agents run to reach the tools. It has to be there after the workstation closes, as the tools have. */
  const makeLauncher = async () => {
    const executable = await runtime.find();
    // Inside the copy that stays, in the portable version.
    const folder = app.isPackaged ? join(dirname(executable), 'resources', basename(app.getAppPath())) : app.getAppPath();
    const args = app.isPackaged ? [] : ['--app', folder, ...(app.commandLine.hasSwitch(CATALOG_SWITCH) ? ['--catalog', app.commandLine.getSwitchValue(CATALOG_SWITCH)] : ['--tools', join(folder, '..', 'tools')])];
    await writeLauncher(root, { executable, script: join(folder, 'out', 'main', 'agent.js'), args });
    return launcherOf(root);
  };

  const list = async (): Promise<ToolList> => {
    const running = readRunning(root);
    const tools = await Promise.all(
      TOOL_IDS.map(async (id): Promise<ToolState> => {
        const installed = localTool(id) ? 'local' : ((await installer.find(id))?.version ?? null);
        const latest = catalog.get(id);
        return {
          id,
          installed,
          available: latest && { version: latest.version, size: latest.size },
          progress: downloads.get(id)?.progress ?? null,
          ...(id in running && { running: running[id]! }),
        };
      }),
    );
    return { tools, problem: catalog.problem };
  };

  let sent = '';
  const tell = async () => {
    const latest = await list();
    const text = JSON.stringify(latest);
    if (text === sent) return;
    sent = text;
    broadcast<WorkstationEvent>({ type: 'tools', list: latest });
  };
  // The tools come and go by themselves, each in its own process.
  const looking = setInterval(() => void tell(), LOOK_EVERY);

  register<WorkstationApi>(WORKSTATION_CHANNELS, {
    listTools: list,
    async refreshCatalog() {
      await catalog.refresh();
      await tell();
    },
    async installTool(value) {
      const id = known.parse(value);
      if (downloads.has(id)) return;
      const latest = catalog.get(id);
      if (!latest) throw new Error('Esta ferramenta ainda não está disponível.');
      const present = await installer.find(id);
      if (present && compareVersions(present.version, latest.version) >= 0) return;
      const download = { progress: 0, abort: new AbortController() };
      downloads.set(id, download);
      await tell();
      let told = 0;
      try {
        await installer.install(
          latest,
          (progress) => {
            download.progress = progress;
            // Many small pieces arrive each second.
            if (progress - told < 0.01 && progress < 1) return;
            told = progress;
            void tell();
          },
          download.abort.signal,
        );
      } catch (error) {
        if (!download.abort.signal.aborted) throw error;
      } finally {
        downloads.delete(id);
        await tell();
      }
      void tidy();
      // Ready by the time the user opens it.
      void runtime.find().catch(() => {});
    },
    async cancelInstall(value) {
      downloads.get(known.parse(value))?.abort.abort();
    },
    async uninstallTool(value) {
      const id = known.parse(value);
      if (isRunning(id)) throw new Error('Feche a ferramenta antes de desinstalar.');
      await installer.uninstall(id);
      await tell();
    },
    async openTool(value) {
      const id = known.parse(value);
      if (!localTool(id) && !(await installer.find(id))) throw new Error('Esta ferramenta não está instalada.');
      openTool(id, await runtime.find());
      void makeLauncher().catch(() => {});
    },
    agentLink: (value) => linkState(provider.parse(value), launcherOf(root)),
    async setAgentLink(value, wanted) {
      const [id, on] = [provider.parse(value), z.boolean().parse(wanted)];
      await setLink(id, on ? await makeLauncher() : launcherOf(root), on);
      return linkState(id, launcherOf(root));
    },
  });
  void tidy();
  // An update may have moved what the launcher runs. In the portable version the first one is only made when it is needed.
  if (!isPortable() || existsSync(launcherOf(root))) void makeLauncher().catch(() => {}).then(() => runtime.tidy());
  else void runtime.tidy();
  void catalog.refresh().then(tell);

  return {
    async dispose() {
      clearInterval(looking);
      for (const { abort } of downloads.values()) abort.abort();
    },
  };
}
