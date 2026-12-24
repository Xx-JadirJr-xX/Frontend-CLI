import { runLauncher } from '@platform/main/app/agent-launcher';
import { locateCli } from '@platform/main/cli/locate';
import { runCli } from '@platform/main/cli/run';
import { AGENT_SERVER } from '@platform/shared/agent';
import { PROVIDERS, type ProviderId } from '@platform/shared/provider';
import type { AgentLinkState } from '@tool/shared/ipc';

/** Claude opens the server to see whether it answers. */
const LIMIT = 60_000;

/** The CLIs keep these settings, so they are the ones to read and change them. */
async function mcp(provider: ProviderId, args: string[]) {
  const launch = locateCli(provider);
  if (!launch) throw new Error(`O CLI do ${PROVIDERS[provider].name} não foi encontrado.`);
  return runCli(launch, ['mcp', ...args], LIMIT);
}

/** Whether a CLI has the connection, and whether it is the one of this workstation. */
export async function linkState(provider: ProviderId, launcher: string): Promise<AgentLinkState> {
  const { code, stdout } = await mcp(provider, ['get', AGENT_SERVER, ...(provider === 'codex' ? ['--json'] : [])]);
  if (code !== 0) return 'off';
  // In JSON each bar is written twice.
  return stdout.replaceAll('\\\\', '\\').toLowerCase().includes(launcher.toLowerCase()) ? 'on' : 'other';
}

export async function setLink(provider: ProviderId, launcher: string, on: boolean): Promise<void> {
  const state = await linkState(provider, launcher);
  if (state === 'other') throw new Error(`O ${PROVIDERS[provider].name} já tem um servidor chamado ${AGENT_SERVER}, que não é desta instalação. Remova-o pelo terminal antes.`);
  if ((state === 'on') === on) return;
  // Of the user, for every project.
  const args = on ? ['add', ...(provider === 'claude' ? ['--scope', 'user'] : []), AGENT_SERVER, '--', ...runLauncher(launcher)] : ['remove', AGENT_SERVER];
  const { code, stdout, stderr } = await mcp(provider, args);
  if (code !== 0) throw new Error(stderr.trim() || stdout.trim() || `O comando falhou (código ${code}).`);
}
