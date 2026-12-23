import { create } from 'zustand';
import { errorText } from './ui/format';
import { assertSaved, closeAll } from './editor/documents';
import { joinText, lasting, moveDraft, NEW_DRAFT, saveDrafts, savedDrafts, shelf } from './session/drafts';
import { takeOldDefaults } from './choices';
import { closeTerminal } from './panel/terminals';
import { forgetFocus } from './shell/focusRequest';
import { useLayout } from './shell/layout';
import type { AppEvent, NewSession } from '@shared/ipc';
import type { ProviderId } from '@shared/provider';
import type { ConversationChange, HistoryEntry, Project } from '@shared/workspace';
import { DEFAULT_SETTINGS, type AppSettings, type SettingsChange } from '@shared/settings';
import { applyEvent, MAX_ATTACHMENTS, type Attachment, type SessionSnapshot, type UsageLimit } from '@shared/session';

type SessionMessage = Extract<AppEvent, { type: 'session' }>;

export type View = { screen: 'new' } | { screen: 'git'; cwd: string } | { screen: 'environment' } | { screen: 'settings' } | { screen: 'extensions' } | { screen: 'session'; id: string };

interface AppState {
  sessions: Record<string, SessionSnapshot>;
  limits: Partial<Record<ProviderId, UsageLimit[]>>;
  view: View;
  settings: AppSettings;
  updateSettings: (changes: SettingsChange) => Promise<void>;
  projects: Project[];
  /** Grows when the app itself changes a repository, for whoever shows its state. */
  repositoryVersion: number;
  repositoryChanged: () => void;
  /** Unsent text of each conversation, kept while the user looks at another one. */
  drafts: Record<string, string>;
  /** What goes along with each unsent message. */
  attachments: Record<string, Attachment[]>;
  addAttachments: (id: string, added: Attachment[]) => void;
  /** Additions still being read, for each message. */
  attaching: Record<string, number>;
  setAttaching: (id: string, change: 1 | -1) => void;
  removeAttachment: (id: string, attachment: string) => void;
  /** Empties the field and returns what was in it, to put back if sending fails. */
  takeDraft: (id: string) => { text: string; attachments: Attachment[] };
  /** Puts back what could not be sent, before anything written since. */
  returnDraft: (id: string, taken: { text: string; attachments: Attachment[] }) => void;
  /** A new conversation is on its way, which takes a while when it gets a copy of the project. */
  starting: boolean;
  /** Two conversations side by side, left and right. `view` says which one has the focus. */
  pair: [string, string] | null;
  /** Keeps the current conversation on the screen and puts this one next to it. */
  showBeside: (id: string) => void;
  /** Leaves only the other side. */
  closeSide: (id: string) => void;
  show: (view: View) => void;
  /** Resolves to false when the user declined to trust the folder. */
  createSession: (session: NewSession) => Promise<boolean>;
  closeSession: (id: string) => Promise<void>;
  /** Closes the conversation and removes its copy of the project. */
  removeWorktree: (id: string) => Promise<void>;
  message: { text: string; tone: 'info' | 'error' } | null;
  /** Shows why something failed, for actions with no place of their own to say it. */
  attempt: (action: Promise<unknown>) => void;
  dismiss: () => void;
  openHistory: (entry: HistoryEntry, beside?: boolean) => Promise<void>;
  loadProjects: () => Promise<void>;
  updateConversation: (entry: Pick<HistoryEntry, 'provider' | 'nativeId'>, change: ConversationChange) => Promise<void>;
  removeProject: (path: string) => Promise<void>;
  setDraft: (id: string, change: string | ((current: string) => string)) => void;
}

/** Events of a conversation whose snapshot has not arrived yet. */
const early = new Map<string, SessionMessage[]>();
/** Conversations that were closed, and where their unsent messages wait. */
const closed = new Map<string, string>();
let latestLoad = 0;

function catchUp(snapshot: SessionSnapshot): SessionSnapshot {
  const missed = early.get(snapshot.id) ?? [];
  early.delete(snapshot.id);
  return missed.filter(({ seq }) => seq > snapshot.seq).reduce((state, { event }) => applyEvent(state, event), snapshot);
}

/** Where a message goes now. Sending or attaching can end after the conversation was closed, or even opened again. */
function placeOf(id: string): string {
  const waiting = closed.get(id);
  if (!waiting) return id;
  return Object.values(useApp.getState().sessions).find((session) => lasting(session) === waiting)?.id ?? waiting;
}

export const useApp = create<AppState>()((set, get) => ({
  sessions: {},
  limits: {},
  projects: [],
  repositoryVersion: 0,
  repositoryChanged: () => set({ repositoryVersion: get().repositoryVersion + 1 }),
  drafts: {},
  attachments: {},
  attaching: {},
  starting: false,
  setAttaching(id, change) {
    const { attaching } = get();
    set({ attaching: { ...attaching, [id]: (attaching[id] ?? 0) + change } });
  },
  addAttachments(target, added) {
    const id = placeOf(target);
    const { attachments } = get();
    const all = [...(attachments[id] ?? []), ...added];
    set({ attachments: { ...attachments, [id]: all.slice(0, MAX_ATTACHMENTS) } });
    if (all.length > MAX_ATTACHMENTS) set({ message: { text: `Cada mensagem leva até ${MAX_ATTACHMENTS} anexos. Os demais ficaram de fora.`, tone: 'error' } });
  },
  removeAttachment(id, attachment) {
    const { attachments } = get();
    set({ attachments: { ...attachments, [id]: (attachments[id] ?? []).filter((item) => item.id !== attachment) } });
  },
  takeDraft(id) {
    const { drafts, attachments } = get();
    const taken = { text: (drafts[id] ?? '').trim(), attachments: attachments[id] ?? [] };
    set({ drafts: { ...drafts, [id]: '' }, attachments: { ...attachments, [id]: [] } });
    return taken;
  },
  returnDraft(id, { text, attachments }) {
    get().setDraft(id, (current) => joinText(text, current));
    get().addAttachments(id, attachments);
  },
  view: { screen: 'new' },
  settings: DEFAULT_SETTINGS,
  async updateSettings(changes) {
    set({ settings: await window.app.updateSettings(changes) });
  },
  pair: null,
  showBeside(id) {
    forgetFocus();
    const { view, pair } = get();
    const current = view.screen === 'session' ? view.id : null;
    if (!current || current === id) return get().show({ screen: 'session', id });
    // With two already there, the other side is the one that changes.
    set({ pair: pair?.[0] === current || !pair?.includes(current) ? [current, id] : [id, current], view: { screen: 'session', id } });
  },
  closeSide(id) {
    const { pair } = get();
    if (!pair?.includes(id)) return;
    const { view } = get();
    const other = pair.find((side) => side !== id)!;
    // From another screen the user stays there.
    set({ pair: null, view: view.screen === 'session' && view.id === id ? { screen: 'session', id: other } : view });
  },
  show(view) {
    forgetFocus();
    const { view: before, pair } = get();
    if (view.screen !== 'session' || !pair || pair.includes(view.id)) return set({ view });
    // Another conversation takes the place of the one that had the focus.
    const focused = before.screen === 'session' && pair.includes(before.id) ? before.id : null;
    set({ view, pair: focused ? (pair.map((side) => (side === focused ? view.id : side)) as [string, string]) : null });
  },
  async createSession(session) {
    const snapshot = await window.app.createSession(session);
    if (!snapshot) return false;
    const current = catchUp(snapshot);
    set({ sessions: { ...get().sessions, [current.id]: current } });
    get().show({ screen: 'session', id: current.id });
    void get().loadProjects();
    return true;
  },
  async closeSession(id) {
    closeTerminal(id);
    const { [id]: session, ...sessions } = get().sessions;
    closed.set(id, session ? shelf(session) : NEW_DRAFT);
    // What was written and not sent waits for the conversation to be opened again.
    if (session) set(moveDraft(get(), id, shelf(session)));
    get().closeSide(id);
    const { view } = get();
    set({ sessions, view: view.screen === 'session' && view.id === id ? { screen: 'new' } : view });
    await window.app.closeSession(id);
    await get().loadProjects();
  },
  message: null,
  attempt(action) {
    action.catch((reason: unknown) => set({ message: { text: errorText(reason), tone: 'error' } }));
  },
  dismiss: () => set({ message: null }),
  async removeWorktree(id) {
    const session = get().sessions[id];
    if (session) assertSaved(session.cwd);
    // A terminal open in the folder would keep it locked.
    closeTerminal(id);
    const { branchKept } = await window.app.removeWorktree(id);
    if (session) closeAll(session.cwd);
    await get().closeSession(id);
    if (branchKept) {
      const text = `A cópia foi removida. A branch ${session?.worktree?.branch} foi mantida porque tem commits não integrados.`;
      set({ message: { text, tone: 'info' } });
    }
  },
  async openHistory(entry, beside = false) {
    const snapshot = await window.app.openHistory(entry);
    if (!snapshot) return;
    // It may already be open here, with events the snapshot does not have yet.
    const current = get().sessions[snapshot.id] ?? catchUp(snapshot);
    const known = lasting(current);
    set({ sessions: { ...get().sessions, [current.id]: current }, ...(known && moveDraft(get(), known, current.id)) });
    if (beside) get().showBeside(current.id);
    else get().show({ screen: 'session', id: current.id });
  },
  async loadProjects() {
    const load = ++latestLoad;
    const projects = await window.app.listProjects();
    // An older request can finish last, with projects that have changed since.
    if (load === latestLoad) set({ projects });
  },
  async updateConversation({ provider, nativeId }, change) {
    await window.app.updateConversation(provider, nativeId, change);
    await get().loadProjects();
  },
  async removeProject(path) {
    await window.app.removeProject(path);
    await get().loadProjects();
  },
  setDraft(target, change) {
    const id = placeOf(target);
    const { drafts } = get();
    set({ drafts: { ...drafts, [id]: typeof change === 'string' ? change : change(drafts[id] ?? '') } });
  },
}));

function receive(message: AppEvent): void {
  const { sessions, limits } = useApp.getState();
  if (message.type === 'settings') useApp.setState({ settings: message.settings });
  if (message.type === 'limit') {
    const others = (limits[message.provider] ?? []).filter(({ label }) => label !== message.limit.label);
    useApp.setState({ limits: { ...limits, [message.provider]: [...others, message.limit] } });
    return;
  }
  if (message.type === 'new-session') useApp.getState().show({ screen: 'new' });
  if (message.type === 'show-session' && sessions[message.sessionId]) {
    useApp.getState().show({ screen: 'session', id: message.sessionId });
  }
  if (message.type !== 'session') return;
  const { sessionId, seq, event } = message;
  if (closed.has(sessionId)) return;
  const session = sessions[sessionId];
  if (!session) early.set(sessionId, [...(early.get(sessionId) ?? []), message]);
  else if (seq > session.seq) useApp.setState({ sessions: { ...sessions, [sessionId]: applyEvent(session, event) } });
}

/** Listens first and loads afterwards, so nothing is lost in between. */
export async function connect(): Promise<void> {
  window.app.onEvent(receive);
  void useApp.getState().loadProjects();
  // Conversations may have been started in the terminal in the meantime.
  window.addEventListener('focus', () => void useApp.getState().loadProjects());
  const [open, limits, settings] = await Promise.all([window.app.listSessions(), window.app.listLimits(), window.app.getSettings()]);
  useApp.setState((state) => ({
    settings,
    limits: { ...limits, ...state.limits },
    sessions: { ...Object.fromEntries(open.map((session) => [session.id, catchUp(session)])), ...state.sessions },
    // Conversations that are still open, when only the page was loaded again, get theirs back.
    ...open.reduce((drafts, session) => (session.nativeId ? moveDraft(drafts, shelf(session), session.id) : drafts), savedDrafts()),
  }));
  let saving: ReturnType<typeof setTimeout> | undefined;
  const save = () => {
    clearTimeout(saving);
    saveDrafts(useApp.getState(), useApp.getState().sessions);
  };
  useApp.subscribe(({ drafts, attachments }, before) => {
    if (drafts === before.drafts && attachments === before.attachments) return;
    clearTimeout(saving);
    saving = setTimeout(save, 300);
  });
  window.addEventListener('pagehide', save);
  await bringOldDefaults(settings);
}

/** Version 0.1.0 remembered the last model, effort and permission. They become the defaults. */
async function bringOldDefaults(settings: AppSettings): Promise<void> {
  const old = takeOldDefaults();
  // Those chosen in the settings screen count more.
  if (!old || JSON.stringify(settings.defaults) !== JSON.stringify(DEFAULT_SETTINGS.defaults)) return;
  await useApp.getState().updateSettings({ defaults: old }).catch(() => {});
}

useApp.subscribe(({ pair }, before) => {
  if (Boolean(pair) !== Boolean(before.pair)) useLayout.getState().setSplit(pair !== null);
});
