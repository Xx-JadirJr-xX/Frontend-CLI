import { create } from 'zustand';
import type { AppEvent, NewSession } from '@shared/ipc';
import type { ProviderId } from '@shared/provider';
import { applyEvent, type SessionSnapshot, type UsageLimit } from '@shared/session';

type SessionMessage = Extract<AppEvent, { type: 'session' }>;

export type View = { screen: 'new' } | { screen: 'environment' } | { screen: 'session'; id: string };

interface AppState {
  sessions: Record<string, SessionSnapshot>;
  limits: Partial<Record<ProviderId, UsageLimit[]>>;
  view: View;
  show: (view: View) => void;
  /** Resolves to false when the user declined to trust the folder. */
  createSession: (session: NewSession) => Promise<boolean>;
  closeSession: (id: string) => Promise<void>;
}

/** Events of a conversation whose snapshot has not arrived yet. */
const early = new Map<string, SessionMessage[]>();
const closed = new Set<string>();

function catchUp(snapshot: SessionSnapshot): SessionSnapshot {
  const missed = early.get(snapshot.id) ?? [];
  early.delete(snapshot.id);
  return missed.filter(({ seq }) => seq > snapshot.seq).reduce((state, { event }) => applyEvent(state, event), snapshot);
}

export const useApp = create<AppState>()((set, get) => ({
  sessions: {},
  limits: {},
  view: { screen: 'new' },
  show: (view) => set({ view }),
  async createSession(session) {
    const snapshot = await window.dueto.createSession(session);
    if (!snapshot) return false;
    const current = catchUp(snapshot);
    set({ sessions: { ...get().sessions, [current.id]: current }, view: { screen: 'session', id: current.id } });
    return true;
  },
  async closeSession(id) {
    closed.add(id);
    const { [id]: _, ...sessions } = get().sessions;
    const { view } = get();
    set({ sessions, view: view.screen === 'session' && view.id === id ? { screen: 'new' } : view });
    await window.dueto.closeSession(id);
  },
}));

function receive(message: AppEvent): void {
  const { sessions, limits } = useApp.getState();
  if (message.type === 'limit') {
    const others = (limits[message.provider] ?? []).filter(({ label }) => label !== message.limit.label);
    useApp.setState({ limits: { ...limits, [message.provider]: [...others, message.limit] } });
    return;
  }
  const { sessionId, seq, event } = message;
  if (closed.has(sessionId)) return;
  const session = sessions[sessionId];
  if (!session) early.set(sessionId, [...(early.get(sessionId) ?? []), message]);
  else if (seq > session.seq) useApp.setState({ sessions: { ...sessions, [sessionId]: applyEvent(session, event) } });
}

/** Listens first and loads afterwards, so nothing is lost in between. */
export async function connect(): Promise<void> {
  window.dueto.onEvent(receive);
  const [open, limits] = await Promise.all([window.dueto.listSessions(), window.dueto.listLimits()]);
  useApp.setState((state) => ({
    limits: { ...limits, ...state.limits },
    sessions: { ...Object.fromEntries(open.map((session) => [session.id, catchUp(session)])), ...state.sessions },
  }));
}
