import type { Activity } from '@platform/shared/ipc';
import type { ProviderId } from '@platform/shared/provider';
import type { ToolId } from '@platform/shared/tools';

/** The ones that are open, by name, and what is going on in each. */
export type RunningTools = Record<string, Activity | null>;

/** `other` is a server with the same name that is not this one. */
export type AgentLinkState = 'on' | 'off' | 'other';

export interface WorkstationApi {
  runningTools(): Promise<RunningTools>;
  /** Opens a tool, or brings it to the front. */
  openTool(id: ToolId): Promise<void>;
  /** Whether a CLI is connected to the tools. */
  agentLink(provider: ProviderId): Promise<AgentLinkState>;
  /** Adds the connection to the settings of the CLI, or takes it out. */
  setAgentLink(provider: ProviderId, on: boolean): Promise<AgentLinkState>;
}

export const WORKSTATION_CHANNELS = {
  runningTools: 'workstation:running-tools',
  openTool: 'workstation:open-tool',
  agentLink: 'workstation:agent-link',
  setAgentLink: 'workstation:set-agent-link',
} as const satisfies Record<keyof WorkstationApi, string>;

export type WorkstationEvent = { type: 'tools'; running: RunningTools };
