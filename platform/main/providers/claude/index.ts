import { readFile } from 'node:fs/promises';
import { query, type Options, type PermissionMode, type Query, type SDKUserMessage } from '@anthropic-ai/claude-agent-sdk';
import type { AgentCommand, Attachment, ModelOption, PermissionLevel, RequestAnswer, SessionSettings, UsageLimit } from '@platform/shared/session';
import { imageFormat, withFiles } from '../../attachments';
import { childEnv } from '../../cli/env';
import { locateCli } from '../../cli/locate';
import { checkEnvironment } from '../environment';
import type { AgentProvider, AgentSession, StartOptions } from '../types';
import { findClaudeHistory, listClaudeHistory, readClaudeHistory } from './history';
import { ClaudeMapper } from './mapper';
import { PermissionGate } from './permissions';

const MODES: Record<PermissionLevel, PermissionMode> = { plan: 'plan', ask: 'default', edits: 'acceptEdits' };

/** Always the CLI the user installed, never the copy that ships with the SDK. */
function cliOptions(): Pick<Options, 'pathToClaudeCodeExecutable' | 'executable' | 'env'> {
  const launch = locateCli('claude');
  if (!launch) throw new Error('O CLI do Claude não foi encontrado.');
  const [script] = launch.prefixArgs;
  return {
    pathToClaudeCodeExecutable: script ?? launch.command,
    ...(script && { executable: 'node' as const }),
    env: childEnv(),
  };
}

/** A queue the SDK reads user messages from for as long as the conversation is open. */
class MessageQueue implements AsyncIterable<SDKUserMessage> {
  private readonly pending: SDKUserMessage[] = [];
  private wake: (() => void) | null = null;
  private ended = false;

  push(content: SDKUserMessage['message']['content']): void {
    this.pending.push({ type: 'user', message: { role: 'user', content }, parent_tool_use_id: null });
    this.wake?.();
  }

  end(): void {
    this.ended = true;
    this.wake?.();
  }

  async *[Symbol.asyncIterator](): AsyncGenerator<SDKUserMessage> {
    for (;;) {
      const next = this.pending.shift();
      if (next) yield next;
      else if (this.ended) return;
      else await new Promise<void>((resolve) => (this.wake = resolve));
    }
  }
}

/** Plain text when there is nothing else, so slash commands are still recognised. */
export async function messageContent(text: string, attachments: Attachment[]): Promise<SDKUserMessage['message']['content']> {
  const full = withFiles(text, attachments);
  const images = attachments.filter(({ kind }) => kind === 'image');
  if (!images.length) return full;
  const blocks = await Promise.all(
    images.map(async ({ path, name }) => {
      const data = await readFile(path);
      const format = imageFormat(data);
      if (!format) throw new Error(`"${name}" não pôde ser lida.`);
      return { type: 'image' as const, source: { type: 'base64' as const, media_type: format.type, data: data.toString('base64') } };
    }),
  );
  return full ? [...blocks, { type: 'text', text: full }] : blocks;
}

class ClaudeSession implements AgentSession {
  private readonly queue = new MessageQueue();
  private readonly gate: PermissionGate;
  private readonly query: Query;
  private closing = false;
  private stderr = '';

  constructor(
    private readonly options: StartOptions,
    onLimit: (limit: UsageLimit) => void,
  ) {
    const { cwd, settings, resume, emit } = options;
    this.gate = new PermissionGate(
      (request) => emit({ type: 'request', request }),
      (id) => emit({ type: 'request-closed', id }),
    );
    this.query = query({
      prompt: this.queue,
      options: {
        ...cliOptions(),
        cwd,
        ...(settings.model && { model: settings.model }),
        ...(settings.effort && { effort: settings.effort as Options['effort'] }),
        ...(resume && { resume }),
        permissionMode: MODES[settings.permission],
        canUseTool: this.gate.canUseTool,
        includePartialMessages: true,
        // Same behaviour as in the terminal: the user's settings, CLAUDE.md and skills apply.
        settingSources: ['user', 'project', 'local'],
        systemPrompt: { type: 'preset', preset: 'claude_code' },
        ...(options.tools === false && { tools: [], mcpServers: options.servers ?? {}, strictMcpConfig: true, ...(options.servers && { allowedTools: Object.keys(options.servers).map((name) => `mcp__${name}`) }) }),
        stderr: (data) => (this.stderr = (this.stderr + data).slice(-2000)),
      },
    });
    void this.read(new ClaudeMapper({ event: emit, limit: onLimit }));
  }

  private async read(mapper: ClaudeMapper): Promise<void> {
    let error: string | null = null;
    try {
      for await (const message of this.query) mapper.handle(message);
      if (!this.closing) error = 'O processo do Claude foi encerrado.';
    } catch (reason) {
      if (!this.closing) error = [reason instanceof Error ? reason.message : String(reason), this.stderr.trim()].filter(Boolean).join('\n');
    }
    this.gate.cancelAll();
    this.options.emit({ type: 'closed', error });
  }

  async send(text: string, attachments: Attachment[]): Promise<void> {
    const content = await messageContent(text, attachments);
    this.options.emit({ type: 'turn-started' });
    this.queue.push(content);
  }

  answer(requestId: string, answer: RequestAnswer): void {
    const request = this.gate.answer(requestId, answer);
    // Approving a plan leaves plan mode. The next steps still ask before acting.
    if (request?.kind === 'plan' && answer.kind === 'decision' && answer.decision !== 'deny') {
      void this.updateSettings({ permission: 'ask' });
    }
  }

  async interrupt(): Promise<void> {
    await this.query.interrupt();
    this.gate.cancelAll();
  }

  async updateSettings(changes: Partial<SessionSettings>): Promise<void> {
    if (changes.model !== undefined) await this.query.setModel(changes.model ?? undefined);
    if (changes.effort !== undefined) {
      await this.query.applyFlagSettings({ effortLevel: changes.effort as 'low' | null });
    }
    if (changes.permission) await this.query.setPermissionMode(MODES[changes.permission]);
    this.options.emit({ type: 'settings', settings: changes });
  }

  async close(): Promise<void> {
    this.closing = true;
    this.gate.cancelAll();
    this.queue.end();
    this.query.close();
  }
}

export class ClaudeProvider implements AgentProvider {
  readonly id = 'claude' as const;

  constructor(private readonly onLimit: (limit: UsageLimit) => void) {}

  checkEnvironment() {
    return checkEnvironment(this.id);
  }

  async listModels(): Promise<ModelOption[]> {
    const probe = query({ prompt: new MessageQueue(), options: { ...cliOptions(), settingSources: ['user'] } });
    try {
      const models = await probe.supportedModels();
      return models.map((model) => ({
        id: model.value,
        name: model.displayName,
        description: model.description,
        efforts: model.supportedEffortLevels ?? [],
        isDefault: model.value === 'default',
      }));
    } finally {
      probe.close();
    }
  }

  async listCommands(cwd: string): Promise<AgentCommand[]> {
    const probe = query({ prompt: new MessageQueue(), options: { ...cliOptions(), cwd, settingSources: ['user', 'project', 'local'] } });
    try {
      return (await probe.supportedCommands()).map(({ name, description }) => ({ name, description }));
    } finally {
      probe.close();
    }
  }

  listHistory = listClaudeHistory;
  findHistory = findClaudeHistory;
  readHistory = readClaudeHistory;

  async start(options: StartOptions): Promise<AgentSession> {
    return new ClaudeSession(options, this.onLimit);
  }

  dispose(): void {}
}
