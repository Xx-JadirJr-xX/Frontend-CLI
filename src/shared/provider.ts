export type ProviderId = 'claude' | 'codex';

export const PROVIDER_IDS: readonly ProviderId[] = ['claude', 'codex'];

export interface ProviderInfo {
  id: ProviderId;
  name: string;
  /** Command the user runs in their own terminal to sign in. The app never runs it. */
  loginCommand: string;
  installUrl: string;
  /** CLI versions this build of the app was exercised against. */
  testedVersion: string;
}

export const PROVIDERS: Record<ProviderId, ProviderInfo> = {
  claude: {
    id: 'claude',
    name: 'Claude',
    loginCommand: 'claude auth login',
    installUrl: 'https://code.claude.com/docs/en/setup',
    testedVersion: '2.1.317',
  },
  codex: {
    id: 'codex',
    name: 'Codex',
    loginCommand: 'codex login',
    installUrl: 'https://developers.openai.com/codex/cli',
    testedVersion: '0.166.0',
  },
};

export type AuthState = 'signed-in' | 'signed-out' | 'unknown';

export interface EnvStatus {
  provider: ProviderId;
  installed: boolean;
  path: string | null;
  version: string | null;
  auth: AuthState;
  /** Human description of the sign-in method, as the CLI reports it. Never a credential. */
  authMethod: string | null;
  warnings: string[];
  /** Set when a check itself failed, as opposed to reporting a negative result. */
  error: string | null;
}

export function isReady(status: EnvStatus | undefined): boolean {
  return status?.installed === true && status.auth === 'signed-in';
}
