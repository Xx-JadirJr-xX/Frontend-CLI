import { randomUUID } from 'node:crypto';
import type { ProviderId } from '@shared/provider';
import {
  applyEvent,
  sessionStatus,
  type Attachment,
  type Origin,
  type RequestAnswer,
  type SessionEvent,
  type SessionSettings,
  type SessionSnapshot,
  type SessionStatus,
} from '@shared/session';
import type { AgentProvider, AgentSession } from '../providers/types';
import type { UsageRecord } from '../store';

type Place = Pick<SessionSnapshot, 'provider' | 'settings' | 'cwd' | 'project' | 'worktree'>;

export interface CreateSession extends Place {
  prompt: string;
  attachments: Attachment[];
  /** Taken from the prompt when absent. */
  title?: string;
  origin: Origin | null;
}

export interface OpenHistory extends Place {
  title: string;
  nativeId: string;
}

export interface ManagerOptions {
  providers: Record<ProviderId, AgentProvider>;
  broadcast: (sessionId: string, seq: number, event: SessionEvent) => void;
  recordUsage: (record: UsageRecord) => void;
  /** A conversation the user named has just got its id in the CLI. */
  onNamed?: (session: SessionSnapshot) => void;
  /** May refuse work in a folder by throwing. */
  beforeWork?: (cwd: string) => Promise<void>;
  onStatus?: (session: SessionSnapshot, before: SessionStatus, after: SessionStatus) => void;
}

interface Entry {
  snapshot: SessionSnapshot;
  /** null until the first message, for a conversation opened from the history. */
  agent: AgentSession | null;
  starting: Promise<AgentSession> | null;
  /** Messages on their way to the agent, which does not show as running yet. */
  sending: number;
  /** The user gave it a name of their own. */
  named: boolean;
  /** Streamed text waiting to be sent, joined to spare one IPC message per token. */
  buffered: Extract<SessionEvent, { type: 'text' | 'output' }> | null;
  timer: NodeJS.Timeout | null;
}

function changedSettings(from: SessionSettings, to: SessionSettings): Partial<SessionSettings> {
  return Object.fromEntries(Object.entries(to).filter(([key, value]) => from[key as keyof SessionSettings] !== value));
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

  get(id: string): SessionSnapshot {
    return this.find(id).snapshot;
  }

  async create({ prompt, attachments, title = titleFrom(prompt) || attachments[0]?.name || 'Sem título', ...details }: CreateSession): Promise<SessionSnapshot> {
    const entry = this.add({ ...details, title, nativeId: null });
    const { id } = entry.snapshot;
    try {
      await this.connect(entry);
      await this.send(id, prompt, attachments);
    } catch (error) {
      this.entries.delete(id);
      await entry.agent?.close().catch(() => {});
      throw error;
    }
    return entry.snapshot;
  }

  /** Shows a past conversation. Its CLI starts only if the user writes something. */
  async openHistory(details: OpenHistory): Promise<SessionSnapshot> {
    const { provider, cwd, nativeId } = details;
    const find = () => [...this.entries.values()].find(({ snapshot }) => snapshot.provider === provider && snapshot.nativeId === nativeId);
    const open = find();
    if (open) return open.snapshot;
    const events = await this.options.providers[provider].readHistory(cwd, nativeId);
    // A second click may have opened it while the first was reading.
    const entry = find() ?? this.add({ ...details, origin: null });
    if (entry.snapshot.seq === 0) entry.snapshot = { ...events.reduce(applyEvent, entry.snapshot), seq: 0 };
    return entry.snapshot;
  }

  async send(id: string, text: string, attachments: Attachment[] = []): Promise<void> {
    const entry = this.find(id);
    entry.sending += 1;
    try {
      await this.options.beforeWork?.(entry.snapshot.cwd);
      const agent = await this.connect(entry);
      const message = randomUUID();
      this.emit(entry, { type: 'item', item: { kind: 'user', id: message, text, ...(attachments.length && { attachments }) } });
      await agent.send(text, attachments).catch((error: unknown) => {
        this.emit(entry, { type: 'item-removed', id: message });
        throw error;
      });
    } finally {
      entry.sending -= 1;
    }
  }

  active(): SessionSnapshot[] {
    return [...this.entries.values()]
      .filter(({ sending, snapshot }) => sending > 0 || ['running', 'waiting'].includes(sessionStatus(snapshot)))
      .map(({ snapshot }) => snapshot);
  }

  answer(id: string, requestId: string, answer: RequestAnswer): void {
    this.find(id).agent?.answer(requestId, answer);
  }

  async interrupt(id: string): Promise<void> {
    await this.find(id).agent?.interrupt();
  }

  async updateSettings(id: string, changes: Partial<SessionSettings>): Promise<void> {
    const entry = this.find(id);
    if (entry.agent) await entry.agent.updateSettings(changes);
    else this.emit(entry, { type: 'settings', settings: changes });
  }

  rename(id: string, title: string): void {
    const entry = this.find(id);
    entry.named = true;
    this.emit(entry, { type: 'title', title });
  }

  /** Ends the CLI but keeps the conversation, which resumes if the user writes again. */
  async release(id: string): Promise<void> {
    const entry = this.find(id);
    const { agent } = entry;
    entry.agent = null;
    await agent?.close();
  }

  async close(id: string): Promise<void> {
    const entry = this.entries.get(id);
    if (!entry) return;
    this.entries.delete(id);
    if (entry.timer) clearTimeout(entry.timer);
    await entry.agent?.close();
  }

  /** Asks politely, but stops the processes even when a CLI no longer answers. */
  async dispose(graceMs = 1500): Promise<void> {
    const closing = Promise.allSettled([...this.entries.keys()].map((id) => this.close(id)));
    await Promise.race([closing, new Promise((resolve) => setTimeout(resolve, graceMs))]);
    for (const provider of Object.values(this.options.providers)) provider.dispose();
  }

  private find(id: string): Entry {
    const entry = this.entries.get(id);
    if (!entry) throw new Error('Esta conversa não está mais aberta.');
    return entry;
  }

  private add(details: Place & Pick<SessionSnapshot, 'title' | 'nativeId' | 'origin'>): Entry {
    const entry: Entry = {
      snapshot: { ...details, id: randomUUID(), running: false, closed: false, items: [], requests: [], plan: [], usage: null, seq: 0 },
      agent: null,
      starting: null,
      sending: 0,
      named: false,
      buffered: null,
      timer: null,
    };
    this.entries.set(entry.snapshot.id, entry);
    return entry;
  }

  /** The running agent, started or resumed when there is none. */
  private async connect(entry: Entry): Promise<AgentSession> {
    if (entry.agent) return entry.agent;
    entry.starting ??= this.start(entry).finally(() => (entry.starting = null));
    return entry.starting;
  }

  private async start(entry: Entry): Promise<AgentSession> {
    const { provider, cwd, settings, nativeId } = entry.snapshot;
    const agent = await this.options.providers[provider].start({
      cwd,
      settings,
      ...(nativeId && { resume: nativeId }),
      emit: (event) => this.emit(entry, event),
    });
    try {
      // The user may have changed something while the CLI was starting. What the screen shows
      // has to be in force before the first message, above all the permission.
      for (let applied = settings; applied !== entry.snapshot.settings; ) {
        const wanted = entry.snapshot.settings;
        await agent.updateSettings(changedSettings(applied, wanted));
        applied = wanted;
        // `updateSettings` reports back with an equal copy, which needs no further round.
        if (Object.keys(changedSettings(applied, entry.snapshot.settings)).length === 0) break;
      }
      if (this.entries.get(entry.snapshot.id) !== entry) throw new Error('A conversa foi fechada antes de começar.');
    } catch (error) {
      await agent.close();
      throw error;
    }
    entry.agent = agent;
    return agent;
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
    const before = sessionStatus(entry.snapshot);
    entry.snapshot = applyEvent(entry.snapshot, event);
    if (event.type === 'closed') entry.agent = null;
    const { id, provider, project, nativeId, settings, seq } = entry.snapshot;
    if (event.type === 'usage' && nativeId) {
      this.options.recordUsage({ provider, nativeId, cwd: project, model: settings.model, usage: event.usage });
    }
    if (event.type === 'native-id' && entry.named) this.options.onNamed?.(entry.snapshot);
    this.options.broadcast(id, seq, event);
    const after = sessionStatus(entry.snapshot);
    // Without an error the user ended it, and needs no telling.
    const onPurpose = event.type === 'closed' && event.error === null;
    if (after !== before && !onPurpose) this.options.onStatus?.(entry.snapshot, before, after);
  }
}
