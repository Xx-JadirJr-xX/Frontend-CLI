/** What an agent gets back. A picture is a PNG in base64. */
export type AgentContent = { type: 'text'; text: string } | { type: 'image'; data: string; mimeType: 'image/png' };

/** Something that an agent can ask a tool to do. */
export interface AgentAction {
  /** Lower case, with `_`. The name of the tool is put before it. */
  name: string;
  title: string;
  /** For the agent: what it does and when to use it. */
  description: string;
  /** The JSON Schema of what it takes. */
  input: Record<string, unknown>;
  /** Changes nothing, neither in the tool nor outside of it. */
  readOnly: boolean;
}

/** `agent.json`, in the package of a tool. It is read without opening the tool. */
export interface AgentOffer {
  v: 1;
  /** How the actions work together. */
  instructions: string;
  actions: AgentAction[];
}

/** The name that the connection has in the settings of each CLI. */
export const AGENT_SERVER = 'dev-workstation';
/** What the CLIs run to reach the tools, inside the folder of the workstation. */
export const AGENT_LAUNCHER = ['agent', 'link.cmd'] as const;
