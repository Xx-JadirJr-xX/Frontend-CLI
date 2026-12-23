import type { EnvStatus, ProviderId } from './provider';
import type { ModelOption, RequestAnswer, SessionEvent, SessionSettings, SessionSnapshot, UsageLimit } from './session';

export interface NewSession {
  provider: ProviderId;
  cwd: string;
  settings: SessionSettings;
  prompt: string;
}

/** Everything the interface can ask the main process to do. */
export interface DuetoApi {
  checkEnvironment(provider: ProviderId): Promise<EnvStatus>;
  listModels(provider: ProviderId): Promise<ModelOption[]>;
  openExternal(url: string): Promise<void>;
  pickFolder(): Promise<string | null>;
  listSessions(): Promise<SessionSnapshot[]>;
  /** null when the user declined to trust the folder. */
  createSession(session: NewSession): Promise<SessionSnapshot | null>;
  sendMessage(sessionId: string, text: string): Promise<void>;
  answerRequest(sessionId: string, requestId: string, answer: RequestAnswer): Promise<void>;
  interruptSession(sessionId: string): Promise<void>;
  updateSettings(sessionId: string, changes: Partial<SessionSettings>): Promise<void>;
  closeSession(sessionId: string): Promise<void>;
  listLimits(): Promise<Partial<Record<ProviderId, UsageLimit[]>>>;
}

export const CHANNELS = {
  checkEnvironment: 'env:check',
  listModels: 'env:models',
  openExternal: 'shell:open-external',
  pickFolder: 'dialog:pick-folder',
  listSessions: 'session:list',
  createSession: 'session:create',
  sendMessage: 'session:send',
  answerRequest: 'session:answer',
  interruptSession: 'session:interrupt',
  updateSettings: 'session:settings',
  closeSession: 'session:close',
  listLimits: 'limits:list',
} as const satisfies Record<keyof DuetoApi, string>;

export type AppEvent =
  | { type: 'session'; sessionId: string; seq: number; event: SessionEvent }
  | { type: 'limit'; provider: ProviderId; limit: UsageLimit };

export const EVENT_CHANNEL = 'app:event';

export interface DuetoBridge extends DuetoApi {
  /** Returns a function that stops listening. */
  onEvent(listener: (event: AppEvent) => void): () => void;
}
