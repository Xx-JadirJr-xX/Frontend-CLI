import { getSessionInfo, getSessionMessages, listSessions, type SDKMessage, type SDKSessionInfo, type SessionMessage } from '@anthropic-ai/claude-agent-sdk';
import type { SessionEvent } from '@platform/shared/session';
import type { CliHistoryEntry } from '@platform/shared/session';
import { ClaudeMapper } from './mapper';

const toEntry = ({ sessionId, customTitle, summary, firstPrompt, lastModified }: SDKSessionInfo, cwd: string): CliHistoryEntry => ({
  provider: 'claude',
  nativeId: sessionId,
  title: customTitle || summary || firstPrompt || 'Sem título',
  updatedAt: lastModified,
  cwd,
});

export async function listClaudeHistory(cwd: string): Promise<CliHistoryEntry[]> {
  // Conversations started by this app count as programmatic.
  const sessions = await listSessions({ dir: cwd, limit: 50, includeWorktrees: false, includeProgrammatic: true });
  return sessions.map((session) => toEntry(session, cwd));
}

export async function findClaudeHistory(nativeId: string): Promise<CliHistoryEntry | null> {
  const session = await getSessionInfo(nativeId);
  return session?.cwd ? toEntry(session, session.cwd) : null;
}

/** What the user typed, without what the CLI adds to the conversation on its own. */
export function userText(content: unknown): string {
  const parts = typeof content === 'string' ? [content] : Array.isArray(content) ? content.map((part) => (part?.type === 'text' ? String(part.text) : '')) : [];
  return parts
    .filter((text) => !/^\s*<(command-|local-command-|system-reminder|task-notification|bash-)/.test(text))
    .filter((text) => !/^\[Request interrupted by user/.test(text))
    .join('\n')
    .trim();
}

export function mapClaudeHistory(messages: SessionMessage[]): SessionEvent[] {
  const events: SessionEvent[] = [];
  const mapper = new ClaudeMapper({ event: (event) => events.push(event), limit: () => {} });
  for (const { type, uuid, message, parent_tool_use_id } of messages) {
    if (type === 'system') continue;
    if (type === 'user' && !parent_tool_use_id) {
      const { content } = message as { content?: unknown };
      const pictured = Array.isArray(content) && content.some((part) => part?.type === 'image');
      const text = userText(content) || (pictured ? '[imagem]' : '');
      if (text) events.push({ type: 'item', item: { kind: 'user', id: uuid, text } });
    }
    mapper.handle({ type, message, parent_tool_use_id } as SDKMessage);
  }
  return events;
}

export async function readClaudeHistory(cwd: string, nativeId: string): Promise<SessionEvent[]> {
  return mapClaudeHistory(await getSessionMessages(nativeId, { dir: cwd }));
}
