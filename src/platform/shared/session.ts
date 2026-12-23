import type { ProviderId } from './provider';

/**
 * What the agent may do without asking. Modes that skip every approval exist in
 * both CLIs and are deliberately not offered.
 */
export type PermissionLevel = 'plan' | 'ask' | 'edits';

export const PERMISSIONS: Record<PermissionLevel, { label: string; description: string }> = {
  plan: { label: 'Planejar', description: 'Lê e propõe, sem alterar arquivos' },
  ask: { label: 'Perguntar antes', description: 'Pede aprovação para alterar arquivos e executar comandos' },
  edits: { label: 'Editar arquivos', description: 'Altera arquivos do projeto e pergunta sobre o restante' },
};

export interface SessionSettings {
  /** null uses the default configured in the CLI. */
  model: string | null;
  effort: string | null;
  permission: PermissionLevel;
}

export interface ModelOption {
  id: string;
  name: string;
  description: string;
  efforts: string[];
  isDefault: boolean;
}

/** Something the CLI does when a message begins with `/name`. */
export interface AgentCommand {
  name: string;
  description: string;
}

export interface FileChange {
  path: string;
  kind: 'add' | 'update' | 'delete';
  diff: string;
}

export type ToolKind = 'command' | 'edit' | 'read' | 'search' | 'web' | 'agent' | 'other';
export type ToolStatus = 'running' | 'ok' | 'failed' | 'declined' | 'stopped';

export interface ToolItem {
  kind: 'tool';
  id: string;
  tool: ToolKind;
  title: string;
  status: ToolStatus;
  output: string;
  files: FileChange[];
}

export const MAX_ATTACHMENTS = 20;

export interface Attachment {
  id: string;
  name: string;
  /** Images are shown to the agent. Of other files it gets the path. */
  kind: 'image' | 'file';
  path: string;
}

export type TimelineItem =
  | { kind: 'user'; id: string; text: string; attachments?: Attachment[] }
  | { kind: 'assistant'; id: string; text: string }
  | { kind: 'reasoning'; id: string; text: string }
  | { kind: 'notice'; id: string; tone: 'info' | 'error'; text: string }
  | ToolItem;

export interface Question {
  id: string;
  header: string;
  text: string;
  options: { label: string; description: string }[];
  multiple: boolean;
  allowOther: boolean;
  secret: boolean;
}

export type Decision = 'allow' | 'allow-session' | 'deny';

interface Approval {
  /** The answers the CLI accepts for this request. */
  decisions: Decision[];
  /** Everything approving would grant beyond the action itself, in words the user can judge. */
  grants: string[];
}

export type PendingRequest = { id: string; reason: string | null } & (
  | { kind: 'question'; questions: Question[] }
  | (Approval &
      (
        | { kind: 'command'; command: string; input: boolean }
        | { kind: 'files'; files: FileChange[] }
        | { kind: 'tool'; title: string; detail: string }
        | { kind: 'plan'; plan: string }
      ))
);

export type RequestAnswer =
  | { kind: 'decision'; decision: Decision; message?: string }
  | { kind: 'answers'; answers: Record<string, string[]> };

export interface PlanStep {
  text: string;
  status: 'pending' | 'running' | 'done';
}

/**
 * Totals since the conversation began. `input` always includes the cached part:
 * the CLIs disagree on that, and the adapters settle it.
 */
export interface TokenUsage {
  input: number;
  cached: number;
  output: number;
  contextUsed: number | null;
  contextWindow: number | null;
  /** An estimate made by the CLI, not a bill. null when the CLI does not give one. */
  costUsd: number | null;
}

export interface UsageLimit {
  label: string;
  usedPercent: number;
  resetsAt: number | null;
}

export type SessionEvent =
  | { type: 'item'; item: TimelineItem }
  /** A message the CLI refused was never part of the conversation. */
  | { type: 'item-removed'; id: string }
  | { type: 'text'; id: string; delta: string }
  | { type: 'output'; id: string; delta: string }
  | { type: 'request'; request: PendingRequest }
  | { type: 'request-closed'; id: string }
  | { type: 'plan'; steps: PlanStep[] }
  | { type: 'usage'; usage: TokenUsage }
  | { type: 'settings'; settings: Partial<SessionSettings> }
  | { type: 'native-id'; id: string }
  | { type: 'title'; title: string }
  | { type: 'turn-started' }
  | { type: 'turn-ended' }
  | { type: 'closed'; error: string | null };

export interface Origin {
  sessionId: string;
  kind: 'review' | 'continue';
}

export interface SessionSnapshot {
  id: string;
  provider: ProviderId;
  cwd: string;
  /** The folder the user chose. Differs from `cwd` when the conversation has its own copy. */
  project: string;
  worktree: Worktree | null;
  /** The conversation this one took over from or is reviewing. */
  origin: Origin | null;
  title: string;
  /** The conversation's id inside the CLI. */
  nativeId: string | null;
  settings: SessionSettings;
  running: boolean;
  closed: boolean;
  items: TimelineItem[];
  requests: PendingRequest[];
  plan: PlanStep[];
  usage: TokenUsage | null;
  /** Number of events already applied, so a late snapshot and live events never double up. */
  seq: number;
}

export type SessionStatus = 'waiting' | 'running' | 'idle' | 'closed';

export function sessionStatus(session: Pick<SessionSnapshot, 'closed' | 'requests' | 'running'>): SessionStatus {
  if (session.closed) return 'closed';
  if (session.requests.length > 0) return 'waiting';
  return session.running ? 'running' : 'idle';
}

/** Long outputs stay complete in the CLI's own history; the interface keeps the end. */
export const MAX_OUTPUT = 60_000;

export function clipOutput(text: string): string {
  return text.length <= MAX_OUTPUT ? text : `[início omitido]\n${text.slice(-MAX_OUTPUT)}`;
}

function replaceItem(items: TimelineItem[], id: string, change: (item: TimelineItem) => TimelineItem): TimelineItem[] {
  // Updates almost always target one of the last items.
  const index = items.findLastIndex((item) => item.id === id);
  if (index < 0) return items;
  const next = items.slice();
  next[index] = change(items[index]!);
  return next;
}

/** The only place where session state changes. Used by both the main process and the interface. */
export function applyEvent(session: SessionSnapshot, event: SessionEvent): SessionSnapshot {
  const next = { ...session, seq: session.seq + 1 };
  switch (event.type) {
    case 'item':
      next.items = session.items.some((item) => item.id === event.item.id)
        ? replaceItem(session.items, event.item.id, () => event.item)
        : [...session.items, event.item];
      break;
    case 'item-removed':
      next.items = session.items.filter(({ id }) => id !== event.id);
      break;
    case 'text':
      next.items = replaceItem(session.items, event.id, (item) =>
        'text' in item ? { ...item, text: item.text + event.delta } : item,
      );
      break;
    case 'output':
      next.items = replaceItem(session.items, event.id, (item) =>
        item.kind === 'tool' ? { ...item, output: clipOutput(item.output + event.delta) } : item,
      );
      break;
    case 'request':
      next.requests = [...session.requests.filter(({ id }) => id !== event.request.id), event.request];
      break;
    case 'request-closed':
      next.requests = session.requests.filter(({ id }) => id !== event.id);
      break;
    case 'plan':
      next.plan = event.steps;
      break;
    case 'usage':
      next.usage = event.usage;
      break;
    case 'settings':
      next.settings = { ...session.settings, ...event.settings };
      break;
    case 'native-id':
      next.nativeId = event.id;
      break;
    case 'title':
      next.title = event.title;
      break;
    case 'turn-started':
      next.running = true;
      // A conversation whose process ended comes back when the user writes again.
      next.closed = false;
      break;
    case 'turn-ended':
    case 'closed':
      next.running = false;
      next.requests = [];
      // Anything still "running" was cut short by the end of the turn.
      next.items = session.items.map((item) =>
        item.kind === 'tool' && item.status === 'running' ? { ...item, status: 'stopped' } : item,
      );
      if (event.type === 'closed') {
        next.closed = true;
        if (event.error) {
          next.items.push({ kind: 'notice', id: `closed-${next.seq}`, tone: 'error', text: event.error });
        }
      }
      break;
  }
  return next;
}

/** A copy of the project that belongs to one conversation. */
export interface Worktree {
  path: string;
  /** The folder inside the copy that matches the one the user chose. */
  cwd: string;
  branch: string;
  /** The branch it came from. null when the project was not on one. */
  base: string | null;
  /** The folder the user chose. */
  project: string;
}

/** What a CLI knows of a conversation, started here or in the terminal. */
export interface CliHistoryEntry {
  provider: ProviderId;
  nativeId: string;
  title: string;
  /** Milliseconds. */
  updatedAt: number;
  /** Where it ran: the project, or a copy made for that conversation. */
  cwd: string;
}
