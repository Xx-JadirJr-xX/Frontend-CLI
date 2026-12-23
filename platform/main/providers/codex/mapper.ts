import { clipOutput, type FileChange, type PlanStep, type TimelineItem, type TokenUsage, type ToolStatus, type UsageLimit } from '@platform/shared/session';

/** The parts of the app-server protocol this app reads. Full types: `codex app-server generate-ts`. */
export type CodexItem = { id: string } & (
  | { type: 'userMessage'; content: { type: string; text?: string }[] }
  | { type: 'agentMessage'; text: string }
  | { type: 'plan'; text: string }
  | { type: 'reasoning'; summary: string[]; content: string[] }
  | { type: 'commandExecution'; command: string; status: string; aggregatedOutput: string | null; exitCode: number | null }
  | { type: 'fileChange'; changes: CodexFileChange[]; status: string }
  | { type: 'mcpToolCall'; server: string; tool: string; status: string; error: { message: string } | null; result: { content: unknown[] } | null }
  | { type: 'webSearch'; query: string }
  | { type: 'collabAgentToolCall'; tool: string; prompt: string | null; status: string }
  | { type: 'contextCompaction' }
);

export interface CodexFileChange {
  path: string;
  kind: { type: 'add' | 'update' | 'delete' };
  diff: string;
}

export interface CodexTokenUsage {
  total: CodexTokens;
  last: CodexTokens;
  modelContextWindow: number | null;
}

interface CodexTokens {
  totalTokens: number;
  inputTokens: number;
  cachedInputTokens: number;
  outputTokens: number;
}

export interface CodexRateLimits {
  limitName: string | null;
  primary: CodexWindow | null;
  secondary: CodexWindow | null;
}

interface CodexWindow {
  usedPercent: number;
  windowDurationMins: number | null;
  resetsAt: number | null;
}

const STATUS: Record<string, ToolStatus> = { inProgress: 'running', completed: 'ok', failed: 'failed', declined: 'declined' };
const status = (value: string): ToolStatus => STATUS[value] ?? 'ok';

export function mapFiles(changes: CodexFileChange[]): FileChange[] {
  return changes.map(({ path, kind, diff }) => ({
    path,
    kind: kind.type,
    // For new and deleted files Codex sends the bare content instead of a diff.
    diff:
      kind.type === 'update' || /^@@|^diff /m.test(diff)
        ? diff
        : ['@@', ...diff.replace(/\n$/, '').split('\n').map((line) => (kind.type === 'add' ? '+' : '-') + line)].join('\n'),
  }));
}

/** Codex wraps commands in the shell it launches; the user cares about what is inside. */
export function unwrapCommand(command: string): string {
  const match = /^"?[^"]*?(?:powershell|pwsh|bash|zsh|sh|cmd)(?:\.exe)?"?\s+(?:-NoProfile\s+)?(?:-Command|-lc|-c|\/c)\s+([\s\S]+)$/i.exec(command);
  const inner = match?.[1]?.trim();
  if (!inner) return command;
  const quote = inner[0];
  return (quote === '"' || quote === "'") && inner.endsWith(quote) && inner.length > 1 ? inner.slice(1, -1) : inner;
}

export function mapItem(item: CodexItem): TimelineItem | null {
  const { id } = item;
  const tool = (kind: 'command' | 'edit' | 'web' | 'agent' | 'other', title: string, state: ToolStatus, output = '', files: FileChange[] = []): TimelineItem => ({
    kind: 'tool',
    id,
    tool: kind,
    title,
    status: state,
    output: clipOutput(output),
    files,
  });
  switch (item.type) {
    case 'agentMessage':
    case 'plan':
      return { kind: 'assistant', id, text: item.text };
    case 'reasoning': {
      const text = (item.summary.length ? item.summary : item.content).join('\n\n');
      return text ? { kind: 'reasoning', id, text } : null;
    }
    case 'commandExecution': {
      const failed = item.exitCode !== null && item.exitCode !== 0;
      return tool('command', unwrapCommand(item.command), failed ? 'failed' : status(item.status), item.aggregatedOutput ?? '');
    }
    case 'fileChange': {
      const files = mapFiles(item.changes);
      return tool('edit', files.map(({ path }) => path).join(', '), status(item.status), '', files);
    }
    case 'mcpToolCall': {
      const output = item.error?.message ?? (item.result ? JSON.stringify(item.result.content, null, 2) : '');
      return tool('other', `${item.server}: ${item.tool}`, status(item.status), output);
    }
    case 'webSearch':
      return tool('web', item.query || 'Pesquisa na web', 'ok');
    case 'collabAgentToolCall':
      return tool('agent', item.prompt ?? item.tool, status(item.status));
    case 'contextCompaction':
      return { kind: 'notice', id, tone: 'info', text: 'O histórico foi resumido para liberar contexto.' };
    default:
      return null;
  }
}

export function mapUsage({ total, last, modelContextWindow }: CodexTokenUsage): TokenUsage {
  return {
    input: total.inputTokens,
    cached: total.cachedInputTokens,
    output: total.outputTokens,
    contextUsed: last.totalTokens,
    contextWindow: modelContextWindow,
    costUsd: null,
  };
}

function windowLabel(minutes: number | null): string {
  if (!minutes) return 'Limite';
  if (minutes >= 1440) return `${Math.round(minutes / 1440)} dias`;
  return minutes >= 60 ? `${Math.round(minutes / 60)} horas` : `${minutes} min`;
}

export function mapLimits(limits: CodexRateLimits): UsageLimit[] {
  return [limits.primary, limits.secondary]
    .filter((window) => window !== null && window !== undefined)
    .map((window) => ({ label: windowLabel(window.windowDurationMins), usedPercent: Math.round(window.usedPercent), resetsAt: window.resetsAt }));
}

export function mapPlan(steps: { step: string; status: string }[]): PlanStep[] {
  return steps.map(({ step, status: state }) => ({
    text: step,
    status: state === 'completed' ? 'done' : state === 'inProgress' ? 'running' : 'pending',
  }));
}
