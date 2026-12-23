import { PROVIDERS, type AuthState, type EnvStatus, type ProviderId } from '@platform/shared/provider';
import { locateCli, type CliLaunch } from '../cli/locate';
import { runCli, type RunResult } from '../cli/run';

export interface AuthReport {
  auth: AuthState;
  authMethod: string | null;
}

export function parseVersion(output: string): string | null {
  return /\d+\.\d+\.\d+(?:[-+][\w.]+)?/.exec(output)?.[0] ?? null;
}

/** `claude auth status` prints JSON, and exits 1 when signed out. */
export function parseClaudeAuth({ stdout }: RunResult): AuthReport {
  try {
    const data = JSON.parse(stdout) as { loggedIn?: unknown; authMethod?: unknown };
    if (typeof data.loggedIn !== 'boolean') return { auth: 'unknown', authMethod: null };
    return {
      auth: data.loggedIn ? 'signed-in' : 'signed-out',
      authMethod: data.loggedIn && typeof data.authMethod === 'string' ? data.authMethod : null,
    };
  } catch {
    return { auth: 'unknown', authMethod: null };
  }
}

/** `codex login status` prints a sentence, and exits 1 when signed out. */
export function parseCodexAuth({ code, stdout, stderr }: RunResult): AuthReport {
  const text = `${stdout}\n${stderr}`;
  // With an API key the CLI appends a masked key after " - "; only the method is kept.
  const method = /Logged in using (?:an? )?([^\n]+?)(?: - .*)?\s*(?:\n|$)/i.exec(text)?.[1] ?? null;
  if (code === 0 && method) return { auth: 'signed-in', authMethod: method };
  if (/not logged in/i.test(text)) return { auth: 'signed-out', authMethod: null };
  return { auth: 'unknown', authMethod: null };
}

export function environmentWarnings(
  id: ProviderId,
  version: string | null,
  env: NodeJS.ProcessEnv = process.env,
): string[] {
  const warnings: string[] = [];
  if (id === 'claude' && env.ANTHROPIC_API_KEY) {
    warnings.push(
      'A variável ANTHROPIC_API_KEY está definida. O uso pode ser cobrado nessa chave, e não na conta em que você entrou.',
    );
  }
  const tested = PROVIDERS[id].testedVersion;
  if (version && version !== tested) {
    warnings.push(`Esta versão do CLI ainda não foi homologada. O app foi testado com a ${tested}.`);
  }
  return warnings;
}

const AUTH: Record<ProviderId, { args: string[]; parse: (result: RunResult) => AuthReport }> = {
  claude: { args: ['auth', 'status'], parse: parseClaudeAuth },
  codex: { args: ['login', 'status'], parse: parseCodexAuth },
};

export async function checkEnvironment(
  id: ProviderId,
  launch: CliLaunch | null = locateCli(id),
): Promise<EnvStatus> {
  const status: EnvStatus = {
    provider: id,
    installed: launch !== null,
    path: launch?.path ?? null,
    version: null,
    auth: 'unknown',
    authMethod: null,
    warnings: [],
    error: null,
  };
  if (!launch) return status;

  const [version, auth] = await Promise.allSettled([
    runCli(launch, ['--version']),
    runCli(launch, AUTH[id].args),
  ]);
  if (version.status === 'fulfilled') status.version = parseVersion(version.value.stdout);
  if (auth.status === 'fulfilled') Object.assign(status, AUTH[id].parse(auth.value));

  const failure = [version, auth].find((result) => result.status === 'rejected');
  if (failure) status.error = failure.reason instanceof Error ? failure.reason.message : String(failure.reason);
  else if (status.auth === 'unknown') status.error = 'O CLI respondeu, mas não informou se há uma conta conectada.';
  status.warnings = environmentWarnings(id, status.version);
  return status;
}
