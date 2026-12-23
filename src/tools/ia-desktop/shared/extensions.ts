import type { ProviderId } from '@platform/shared/provider';

export interface McpServer {
  name: string;
  /** The command or address, as text, without what may be a key or a password. */
  target: string;
  state: 'ok' | 'failed' | 'needs-login' | 'disabled' | 'unknown';
  detail: string;
}

export interface NewMcpServer {
  name: string;
  /** A command to run, or a web address. */
  target: string;
  /** Codex keeps every server for all projects. */
  scope: 'user' | 'project';
}

/** Where Claude can keep a server. The same name may be in more than one. */
export type McpScope = 'local' | 'project' | 'user';

/** The file where the user tells an agent how to work, in every project or in one. */
export interface Instructions {
  provider: ProviderId;
  scope: 'user' | 'project';
  path: string;
  /** null when the file does not exist yet. */
  text: string | null;
  /** In another encoding, which saving would damage. */
  readOnly: boolean;
  /** Why it could not be read. */
  problem: string | null;
}

/** Never begins with a hyphen, or the CLI would take it as an option. */
export const SERVER_NAME = /^[A-Za-z0-9_][A-Za-z0-9_-]{0,63}$/;

/** Splits a command as it is typed. Quotes keep spaces together, and a backslash is only that, as in Windows paths. */
export function splitCommand(line: string): string[] {
  return [...line.matchAll(/(?:"([^"]*)"|'([^']*)'|[^\s"']+)+/g)].map(([part]) => part.replace(/"([^"]*)"|'([^']*)'/g, (_, double?: string, single?: string) => double ?? single ?? ''));
}
