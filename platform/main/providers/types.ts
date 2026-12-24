import type { EnvStatus, ProviderId } from '@platform/shared/provider';
import type { AgentCommand, Attachment, ModelOption, RequestAnswer, SessionEvent, SessionSettings, CliHistoryEntry } from '@platform/shared/session';

export interface StartOptions {
  cwd: string;
  settings: SessionSettings;
  /** Continues an existing conversation instead of starting one. */
  resume?: string;
  /**
   * false leaves the agent with nothing but words: no commands, files, sites or servers of the user.
   * Read-only is not that, since it can still read the whole computer.
   */
  tools?: false;
  /** With `tools: false`, servers of tools (MCP) of the app itself, which are all that the agent then has. It uses them without asking. */
  servers?: Record<string, { command: string; args: string[] }>;
  emit: (event: SessionEvent) => void;
}

/** One live conversation. Everything it has to say arrives through `emit`. */
export interface AgentSession {
  /** While a turn is running, the message is added to it. */
  send(text: string, attachments: Attachment[]): Promise<void>;
  answer(requestId: string, answer: RequestAnswer): void;
  interrupt(): Promise<void>;
  updateSettings(changes: Partial<SessionSettings>): Promise<void>;
  close(): Promise<void>;
}

export interface AgentProvider {
  id: ProviderId;
  checkEnvironment(): Promise<EnvStatus>;
  listModels(): Promise<ModelOption[]>;
  listCommands(cwd: string): Promise<AgentCommand[]>;
  /** Conversations the CLI keeps for this folder, wherever they were started. */
  listHistory(cwd: string): Promise<CliHistoryEntry[]>;
  /** One conversation by its id, for those too old to be in the list. null when it is gone. */
  findHistory(nativeId: string): Promise<CliHistoryEntry | null>;
  readHistory(cwd: string, nativeId: string): Promise<SessionEvent[]>;
  start(options: StartOptions): Promise<AgentSession>;
  /** Stops processes shared between sessions. */
  dispose(): void;
}
