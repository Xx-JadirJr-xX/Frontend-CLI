import type { SessionEvent } from '@platform/shared/session';
import type { CliHistoryEntry } from '@platform/shared/session';
import { mapItem, type CodexItem } from './mapper';
import type { CodexRpc } from './rpc';

interface CodexThread {
  id: string;
  name: string | null;
  preview: string;
  /** Seconds. */
  updatedAt: number;
  cwd: string;
  turns: { items: CodexItem[] }[];
}

const toEntry = ({ id, name, preview, updatedAt }: CodexThread, cwd: string): CliHistoryEntry => ({
  provider: 'codex',
  nativeId: id,
  title: name || preview.trim().split('\n')[0] || 'Sem título',
  updatedAt: updatedAt * 1000,
  cwd,
});

export async function listCodexHistory(rpc: CodexRpc, cwd: string): Promise<CliHistoryEntry[]> {
  const { data } = await rpc.request<{ data: CodexThread[] }>('thread/list', {
    cwd,
    limit: 50,
    sortKey: 'updated_at',
    // Reads the index only. Without it Codex scans every conversation file, which takes seconds.
    useStateDbOnly: true,
    // Leaves out the threads Codex opens for its own subagents.
    sourceKinds: ['cli', 'vscode', 'exec', 'appServer'],
  });
  return data.map((thread) => toEntry(thread, cwd));
}

export async function findCodexHistory(rpc: CodexRpc, nativeId: string): Promise<CliHistoryEntry | null> {
  const { thread } = await rpc.request<{ thread: CodexThread }>('thread/read', { threadId: nativeId, includeTurns: false });
  return toEntry(thread, thread.cwd);
}

export function mapCodexHistory(turns: CodexThread['turns']): SessionEvent[] {
  return turns.flatMap(({ items }) =>
    items.flatMap((item): SessionEvent[] => {
      if (item.type === 'userMessage') {
        const pictured = item.content.some(({ type }) => type === 'localImage' || type === 'image');
        const text = item.content.map((part) => part.text ?? '').join('\n').trim() || (pictured ? '[imagem]' : '');
        return text ? [{ type: 'item', item: { kind: 'user', id: item.id, text } }] : [];
      }
      const mapped = mapItem(item);
      return mapped ? [{ type: 'item', item: mapped }] : [];
    }),
  );
}

export async function readCodexHistory(rpc: CodexRpc, nativeId: string): Promise<SessionEvent[]> {
  const { thread } = await rpc.request<{ thread: CodexThread }>('thread/read', { threadId: nativeId, includeTurns: true });
  return mapCodexHistory(thread.turns);
}
