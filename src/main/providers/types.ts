import type { EnvStatus, ProviderId } from '@shared/provider';
import type { ModelOption, RequestAnswer, SessionEvent, SessionSettings } from '@shared/session';

export interface StartOptions {
  cwd: string;
  settings: SessionSettings;
  /** Continues an existing conversation instead of starting one. */
  resume?: string;
  emit: (event: SessionEvent) => void;
}

/** One live conversation. Everything it has to say arrives through `emit`. */
export interface AgentSession {
  /** While a turn is running, the message is added to it. */
  send(text: string): Promise<void>;
  answer(requestId: string, answer: RequestAnswer): void;
  interrupt(): Promise<void>;
  updateSettings(changes: Partial<SessionSettings>): Promise<void>;
  close(): Promise<void>;
}

export interface AgentProvider {
  id: ProviderId;
  checkEnvironment(): Promise<EnvStatus>;
  listModels(): Promise<ModelOption[]>;
  start(options: StartOptions): Promise<AgentSession>;
  /** Stops processes shared between sessions. */
  dispose(): void;
}
