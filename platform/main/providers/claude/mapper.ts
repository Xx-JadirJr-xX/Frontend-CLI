import type { SDKMessage } from '@anthropic-ai/claude-agent-sdk';
import {
  clipOutput,
  type PlanStep,
  type SessionEvent,
  type TimelineItem,
  type TokenUsage,
  type ToolItem,
  type ToolKind,
  type UsageLimit,
} from '@platform/shared/session';
import { claudeFileChange } from '../diff';

type Input = Record<string, unknown>;

const str = (value: unknown): string => (typeof value === 'string' ? value : '');

const TOOLS: Record<string, ToolKind> = {
  Bash: 'command',
  PowerShell: 'command',
  Write: 'edit',
  Edit: 'edit',
  NotebookEdit: 'edit',
  Read: 'read',
  Grep: 'search',
  Glob: 'search',
  WebSearch: 'web',
  WebFetch: 'web',
  Agent: 'agent',
  Task: 'agent',
};

/** Shown elsewhere in the interface: as a question, a plan approval or the step list. */
const HIDDEN = new Set(['AskUserQuestion', 'ExitPlanMode', 'EnterPlanMode', 'TodoWrite', 'TaskCreate', 'TaskUpdate', 'TaskList', 'TaskGet']);

export function describeTool(name: string, input: Input): string {
  const detail =
    str(input.command) ||
    str(input.file_path) ||
    str(input.notebook_path) ||
    str(input.pattern) ||
    str(input.query) ||
    str(input.url) ||
    str(input.description);
  if (detail) return detail;
  const mcp = /^mcp__(.+?)__(.+)$/.exec(name);
  return mcp ? `${mcp[1]}: ${mcp[2]}` : name;
}

function resultText(content: unknown): string {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content
    .map((part: { type?: string; text?: string }) => (part.type === 'text' ? (part.text ?? '') : `[${part.type}]`))
    .join('\n');
}

const LIMIT_LABELS: Record<string, string> = {
  five_hour: '5 horas',
  seven_day: '7 dias',
  seven_day_opus: '7 dias (Opus)',
  seven_day_sonnet: '7 dias (Sonnet)',
};

export interface MapperOutput {
  event: (event: SessionEvent) => void;
  limit: (limit: UsageLimit) => void;
}

/** Turns the Claude Agent SDK's message stream into the app's own events. */
export class ClaudeMapper {
  private readonly tools = new Map<string, ToolItem>();
  private readonly streamed = new Set<string>();
  /** The SDK delivers a message one content block at a time, all with the same message id. */
  private readonly blockCount = new Map<string, number>();
  private readonly tasks = new Map<string, PlanStep>();
  private readonly pendingTasks = new Map<string, string>();
  private streamingMessage = '';
  private nativeId = '';
  private contextUsed: number | null = null;

  constructor(private readonly out: MapperOutput) {}

  handle(message: SDKMessage): void {
    if ('session_id' in message && message.session_id && message.session_id !== this.nativeId) {
      this.nativeId = message.session_id;
      this.out.event({ type: 'native-id', id: message.session_id });
    }
    switch (message.type) {
      case 'stream_event':
        // Subagents report through their parent's tool call.
        if (!message.parent_tool_use_id) this.stream(message.event);
        break;
      case 'assistant':
        if (!message.parent_tool_use_id) this.assistant(message.message);
        break;
      case 'user':
        if (!message.parent_tool_use_id) this.toolResults(message.message.content, message.tool_use_result);
        break;
      case 'rate_limit_event': {
        const { rateLimitType, utilization, resetsAt } = message.rate_limit_info;
        const label = rateLimitType && LIMIT_LABELS[rateLimitType];
        if (label && utilization !== undefined) {
          const usedPercent = Math.round(utilization <= 1 ? utilization * 100 : utilization);
          this.out.limit({ label, usedPercent, resetsAt: resetsAt ?? null });
        }
        break;
      }
      case 'system':
        if (message.subtype === 'compact_boundary') this.notice(message.uuid, 'info', 'O histórico foi resumido para liberar contexto.');
        break;
      case 'result':
        this.out.event({ type: 'usage', usage: this.usage(message) });
        if (message.is_error && message.terminal_reason !== 'aborted_streaming' && message.terminal_reason !== 'aborted_tools') {
          const text = message.subtype === 'success' ? message.result : message.errors.join('\n');
          this.notice(message.uuid, 'error', text || 'A resposta terminou com erro.');
        }
        this.out.event({ type: 'turn-ended' });
        break;
    }
  }

  private notice(id: string, tone: 'info' | 'error', text: string): void {
    this.out.event({ type: 'item', item: { kind: 'notice', id, tone, text } });
  }

  private stream(event: Extract<SDKMessage, { type: 'stream_event' }>['event']): void {
    if (event.type === 'message_start') {
      this.streamingMessage = event.message.id;
    } else if (event.type === 'content_block_start') {
      const id = `${this.streamingMessage}:${event.index}`;
      const kind = event.content_block.type === 'text' ? 'assistant' : event.content_block.type === 'thinking' ? 'reasoning' : null;
      if (!kind) return;
      this.streamed.add(id);
      this.out.event({ type: 'item', item: { kind, id, text: '' } });
    } else if (event.type === 'content_block_delta') {
      const id = `${this.streamingMessage}:${event.index}`;
      if (event.delta.type === 'text_delta') this.out.event({ type: 'text', id, delta: event.delta.text });
      if (event.delta.type === 'thinking_delta') this.out.event({ type: 'text', id, delta: event.delta.thinking });
    }
  }

  private assistant(message: Extract<SDKMessage, { type: 'assistant' }>['message']): void {
    const { usage } = message;
    if (usage?.input_tokens !== undefined) {
      const used =
        usage.input_tokens + (usage.cache_read_input_tokens ?? 0) + (usage.cache_creation_input_tokens ?? 0) + usage.output_tokens;
      // Messages made up by the CLI itself, such as errors, report zero.
      if (used > 0) this.contextUsed = used;
    }
    for (const block of message.content) {
      const index = this.blockCount.get(message.id) ?? 0;
      this.blockCount.set(message.id, index + 1);
      const id = `${message.id}:${index}`;
      if (block.type === 'text' || block.type === 'thinking') {
        const text = block.type === 'text' ? block.text : block.thinking;
        if (!text && !this.streamed.has(id)) continue;
        const item: TimelineItem = { kind: block.type === 'text' ? 'assistant' : 'reasoning', id, text };
        this.out.event({ type: 'item', item });
      } else if (block.type === 'tool_use') {
        this.toolUse(block.id, block.name, block.input as Input);
      }
    }
  }

  private toolUse(id: string, name: string, input: Input): void {
    if (HIDDEN.has(name)) {
      this.trackPlan(id, name, input);
      return;
    }
    const change = claudeFileChange(name, input);
    const item: ToolItem = {
      kind: 'tool',
      id,
      tool: TOOLS[name] ?? 'other',
      title: describeTool(name, input),
      status: 'running',
      output: '',
      files: change ? [change] : [],
    };
    this.tools.set(id, item);
    this.out.event({ type: 'item', item });
  }

  private toolResults(content: unknown, structured: unknown): void {
    if (!Array.isArray(content)) return;
    for (const part of content as { type: string; tool_use_id?: string; content?: unknown; is_error?: boolean }[]) {
      if (part.type !== 'tool_result' || !part.tool_use_id) continue;
      const subject = this.pendingTasks.get(part.tool_use_id);
      if (subject !== undefined) {
        const taskId = (structured as { task?: { id?: string } } | undefined)?.task?.id;
        if (taskId) this.tasks.set(taskId, { text: subject, status: 'pending' });
        this.pendingTasks.delete(part.tool_use_id);
        this.emitTasks();
      }
      const item = this.tools.get(part.tool_use_id);
      if (!item) continue;
      this.tools.delete(part.tool_use_id);
      this.out.event({
        type: 'item',
        item: { ...item, status: part.is_error ? 'failed' : 'ok', output: clipOutput(resultText(part.content)) },
      });
    }
  }

  private trackPlan(id: string, name: string, input: Input): void {
    const status = (value: unknown): PlanStep['status'] =>
      value === 'completed' ? 'done' : value === 'in_progress' ? 'running' : 'pending';
    if (name === 'TodoWrite' && Array.isArray(input.todos)) {
      const steps = (input.todos as Input[]).map((todo) => ({ text: str(todo.content), status: status(todo.status) }));
      this.out.event({ type: 'plan', steps });
    } else if (name === 'TaskCreate') {
      this.pendingTasks.set(id, str(input.subject));
    } else if (name === 'TaskUpdate') {
      const taskId = str(input.taskId);
      const task = this.tasks.get(taskId);
      if (!task) return;
      if (input.status === 'deleted') this.tasks.delete(taskId);
      else {
        this.tasks.set(taskId, {
          text: str(input.subject) || task.text,
          status: input.status === undefined ? task.status : status(input.status),
        });
      }
      this.emitTasks();
    }
  }

  private emitTasks(): void {
    this.out.event({ type: 'plan', steps: [...this.tasks.values()] });
  }

  private usage(result: Extract<SDKMessage, { type: 'result' }>): TokenUsage {
    const models = Object.values(result.modelUsage);
    const sum = (pick: (model: (typeof models)[number]) => number) => models.reduce((total, model) => total + pick(model), 0);
    const cached = sum((model) => model.cacheReadInputTokens);
    // The main model is the one with the most input; helpers such as titles use smaller ones.
    const main = models.toSorted((a, b) => b.inputTokens + b.cacheReadInputTokens - a.inputTokens - a.cacheReadInputTokens)[0];
    return {
      input: sum((model) => model.inputTokens + model.cacheCreationInputTokens) + cached,
      cached,
      output: sum((model) => model.outputTokens),
      contextUsed: this.contextUsed,
      contextWindow: main?.contextWindow || null,
      costUsd: result.total_cost_usd,
    };
  }
}
