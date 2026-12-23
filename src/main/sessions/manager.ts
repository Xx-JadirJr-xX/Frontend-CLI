import { randomUUID } from 'node:crypto';
import type { ProviderId } from '@shared/provider';
import {
  applyEvent,
  type RequestAnswer,
  type SessionEvent,
  type SessionSettings,
  type SessionSnapshot,
} from '@shared/session';
import type { AgentProvider, AgentSession } from '../providers/types';
import type { UsageRecord } from '../store';

export interface CreateSession {
  provider: ProviderId;
  cwd: string;
  settings: SessionSettings;
  prompt: string;
}

export interface ManagerOptions {
  providers: Record<ProviderId, AgentProvider>;
  broadcast: (sessionId: string, seq: number, event: SessionEvent) => void;
  recordUsage: (record: UsageRecord) => void;
}

interface Entry {
  snapshot: SessionSnapshot;
  agent: AgentSession | null;
  /** Streamed text waiting to be sent, joined to spare one IPC message per token. */
  buffered: Extract<SessionEvent, { type: 'text' | 'output' }> | null;
  timer: NodeJS.Timeout | null;
}

const FLUSH_MS = 40;

export function titleFrom(prompt: string): string {
  const line = prompt.trim().split('\n')[0] ?? '';
  return line.length > 60 ? `${line.slice(0, 59).trimEnd()}…` : line;
}

/** Owns every open conversation and the only authoritative copy of its state. */
export class SessionManager {
  private readonly entries = new Map<string, Entry>();

  constructor(private readonly options: ManagerOptions) {}

  list(): SessionSnapshot[] {
    return [...this.entries.values()].map((entry) => {
      this.flush(entry);
      return entry.snapshot;
    });
  }

  async create({ provider, cwd, settings, prompt }: CreateSession): Promise<SessionSnapshot> {
    const entry: Entry = {
      snapshot: {
        id: randomUUID(),
        provider,
        cwd,
        title: titleFrom(prompt),
        nativeId: null,
        settings,
        running: false,
        closed: false,
        items: [],
        requests: [],
        plan: [],
        usage: null,
        seq: 0,
      },
      agent: null,
      buffered: null,
      timer: null,
    };
    const { id } = entry.snapshot;
    this.entries.set(id, entry);
    try {
      entry.agent = await this.options.providers[provider].start({
        cwd,
        settings,
        emit: (event) => this.emit(entry, event),
      });
      await this.send(id, prompt);
    } catch (error) {
      this.entries.delete(id);
      await entry.agent?.close().catch(() => {});
      throw error;
    }
    return entry.snapshot;
  }

  async send(id: string, text: string): Promise<void> {
    const { entry, agent } = this.open(id);
    this.emit(entry, { type: 'item', item: { kind: 'user', id: randomUUID(), text } });
    await agent.send(text);
  }

  answer(id: string, requestId: string, answer: RequestAnswer): void {
    this.open(id).agent.answer(requestId, answer);
  }

  async interrupt(id: string): Promise<void> {
    await this.open(id).agent.interrupt();
  }

  async updateSettings(id: string, changes: Partial<SessionSettings>): Promise<void> {
    await this.open(id).agent.updateSettings(changes);
  }

  async close(id: string): Promise<void> {
    const entry = this.entries.get(id);
    if (!entry) return;
    this.entries.delete(id);
    if (entry.timer) clearTimeout(entry.timer);
    if (!entry.snapshot.closed) await entry.agent?.close();
  }

  /** Asks politely, but stops the processes even when a CLI no longer answers. */
  async dispose(graceMs = 1500): Promise<void> {
    const closing = Promise.allSettled([...this.entries.keys()].map((id) => this.close(id)));
    await Promise.race([closing, new Promise((resolve) => setTimeout(resolve, graceMs))]);
    for (const provider of Object.values(this.options.providers)) provider.dispose();
  }

  private open(id: string): { entry: Entry; agent: AgentSession } {
    const entry = this.entries.get(id);
    if (!entry?.agent || entry.snapshot.closed) throw new Error('Esta conversa não está mais aberta.');
    return { entry, agent: entry.agent };
  }

  private emit(entry: Entry, event: SessionEvent): void {
    // A closed conversation can still have events on the way.
    if (this.entries.get(entry.snapshot.id) !== entry) return;
    if (event.type === 'text' || event.type === 'output') {
      if (entry.buffered && (entry.buffered.type !== event.type || entry.buffered.id !== event.id)) this.flush(entry);
      entry.buffered = entry.buffered ? { ...entry.buffered, delta: entry.buffered.delta + event.delta } : event;
      entry.timer ??= setTimeout(() => this.flush(entry), FLUSH_MS);
      return;
    }
    this.flush(entry);
    this.apply(entry, event);
  }

  private flush(entry: Entry): void {
    if (entry.timer) clearTimeout(entry.timer);
    entry.timer = null;
    const event = entry.buffered;
    entry.buffered = null;
    if (event) this.apply(entry, event);
  }

  private apply(entry: Entry, event: SessionEvent): void {
    entry.snapshot = applyEvent(entry.snapshot, event);
    const { id, provider, cwd, nativeId, settings, seq } = entry.snapshot;
    if (event.type === 'usage' && nativeId) {
      this.options.recordUsage({ provider, nativeId, cwd, model: settings.model, usage: event.usage });
    }
    this.options.broadcast(id, seq, event);
  }
}
