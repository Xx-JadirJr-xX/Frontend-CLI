import type { AgentCommand, Attachment, FileChange, ModelOption, PermissionLevel, RequestAnswer, SessionSettings, UsageLimit } from '@platform/shared/session';
import { withFiles } from '../../attachments';
import { locateCli } from '../../cli/locate';
import { checkEnvironment } from '../environment';
import type { AgentProvider, AgentSession, StartOptions } from '../types';
import { findCodexHistory, listCodexHistory, readCodexHistory } from './history';
import {
  mapFiles,
  mapItem,
  mapLimits,
  mapPlan,
  mapUsage,
  type CodexItem,
  type CodexRateLimits,
  type CodexTokenUsage,
} from './mapper';
import { mapRequest, type CodexRequest } from './requests';
import { CodexRpc, type Params, type RpcId } from './rpc';

interface Policy {
  approvalPolicy: 'on-request';
  sandbox: 'read-only' | 'workspace-write';
  sandboxPolicy: Params;
}

/** "Ask" is enforced by the sandbox: without approval, nothing can be written. */
export function policyFor(permission: PermissionLevel): Policy {
  return permission === 'edits'
    ? {
        approvalPolicy: 'on-request',
        sandbox: 'workspace-write',
        sandboxPolicy: { type: 'workspaceWrite', writableRoots: [], networkAccess: false, excludeTmpdirEnvVar: false, excludeSlashTmp: false },
      }
    : { approvalPolicy: 'on-request', sandbox: 'read-only', sandboxPolicy: { type: 'readOnly', networkAccess: false } };
}

/** Not a skill: the server has a method for it. */
const COMPACT = 'compact';

interface Skill {
  name: string;
  description: string;
  path: string;
}

/** What brings tools that do not need the computer the conversation runs in. */
const TOOL_FEATURES = ['shell_tool', 'unified_exec', 'view_image', 'apps', 'plugins', 'multi_agent', 'image_generation', 'browser_use', 'computer_use', 'in_app_browser', 'tool_suggest', 'hooks'];

/** A conversation with no access to the computer, to sites, or to the servers in the user's configuration. */
async function withoutTools(rpc: CodexRpc, cwd: string, servers: StartOptions['servers'] = {}): Promise<Params> {
  const { config } = await rpc.request<{ config: { mcp_servers?: Record<string, unknown> | null } }>('config/read', { cwd });
  return {
    environments: [],
    config: {
      web_search: 'disabled',
      ...Object.fromEntries(TOOL_FEATURES.map((name) => [`features.${name}`, false])),
      ...Object.fromEntries(Object.keys(config.mcp_servers ?? {}).map((name) => [`mcp_servers.${name}.enabled`, false])),
      // After the ones of the user, so one with the same name gives way.
      ...Object.fromEntries(Object.entries(servers).flatMap(([name, server]) => Object.entries({ ...server, enabled: true, default_tools_approval_mode: 'approve' }).map(([key, value]) => [`mcp_servers.${name}.${key}`, value]))),
    },
  };
}

async function listSkills(rpc: CodexRpc, cwd: string): Promise<Skill[]> {
  const { data } = await rpc.request<{ data: { skills: (Skill & { enabled: boolean; shortDescription?: string })[] }[] }>('skills/list', { cwds: [cwd] });
  return data
    .flatMap(({ skills }) => skills)
    .filter(({ enabled }) => enabled)
    .map(({ name, description, shortDescription, path }) => ({ name, description: shortDescription || description, path }));
}

class CodexSession implements AgentSession {
  private turnId: string | null = null;
  private endedTurnId: string | null = null;
  /** Set between asking for a turn and learning its id. */
  private starting: Promise<unknown> | null = null;
  private readonly files = new Map<string, FileChange[]>();
  private readonly requests = new Map<string, { rpcId: RpcId; entry: CodexRequest }>();
  private settings: SessionSettings;

  constructor(
    private readonly rpc: CodexRpc,
    readonly threadId: string,
    /** What "CLI default" means in this folder. Each turn has to name a model. */
    private readonly defaultModel: string,
    private readonly options: StartOptions,
    private readonly onClose: () => void,
  ) {
    this.settings = options.settings;
    options.emit({ type: 'native-id', id: threadId });
  }

  async send(text: string, attachments: Attachment[]): Promise<void> {
    const command = /^\/(\S+)\s*([\s\S]*)$/.exec(text);
    if (command?.[1] === COMPACT) {
      if (command[2]?.trim() || attachments.length) throw new Error(`O comando /${COMPACT} não aceita texto nem anexos.`);
      return this.compact();
    }
    // Codex takes a skill as a part of the message. Any other text with a slash is just text.
    // Not knowing the skills must not hold back a message that only begins like one.
    const skills = command ? await listSkills(this.rpc, this.options.cwd).catch(() => []) : [];
    const skill = skills.find(({ name }) => name === command![1]);
    const full = withFiles(skill ? `$${skill.name} ${command![2]}`.trim() : text, attachments);
    const input = [
      ...(skill ? [{ type: 'skill', name: skill.name, path: skill.path }] : []),
      ...attachments.filter(({ kind }) => kind === 'image').map(({ path }) => ({ type: 'localImage', path })),
      ...(full ? [{ type: 'text', text: full, text_elements: [] }] : []),
    ];
    await this.starting?.catch(() => {});
    if (this.turnId) {
      await this.rpc.request('turn/steer', { threadId: this.threadId, expectedTurnId: this.turnId, input });
      return;
    }
    const { model, effort, permission } = this.settings;
    const { approvalPolicy, sandboxPolicy } = policyFor(permission);
    this.options.emit({ type: 'turn-started' });
    try {
      const started = this.rpc.request<{ turn: { id: string } }>('turn/start', {
        threadId: this.threadId,
        input,
        approvalPolicy,
        sandboxPolicy,
        ...(model && { model }),
        ...(effort && { effort }),
        collaborationMode: {
          mode: permission === 'plan' ? 'plan' : 'default',
          settings: { model: model ?? this.defaultModel, reasoning_effort: effort, developer_instructions: null },
        },
      });
      this.starting = started;
      const { turn } = await started;
      // A short turn can end before this reply is handled.
      if (this.endedTurnId !== turn.id) this.turnId = turn.id;
    } catch (error) {
      this.options.emit({ type: 'turn-ended' });
      throw error;
    } finally {
      this.starting = null;
    }
  }

  private async compact(): Promise<void> {
    if (this.turnId || this.starting) throw new Error('Espere a resposta terminar para resumir a conversa.');
    await this.rpc.request('thread/compact/start', { threadId: this.threadId });
  }

  answer(requestId: string, answer: RequestAnswer): void {
    const waiting = this.requests.get(requestId);
    if (!waiting) return;
    this.requests.delete(requestId);
    this.rpc.respond(waiting.rpcId, waiting.entry.respond(answer));
    this.options.emit({ type: 'request-closed', id: requestId });
  }

  async interrupt(): Promise<void> {
    // Stopping right after sending must work too.
    await this.starting?.catch(() => {});
    if (this.turnId) await this.rpc.request('turn/interrupt', { threadId: this.threadId, turnId: this.turnId });
  }

  async updateSettings(changes: Partial<SessionSettings>): Promise<void> {
    // Codex takes settings with each turn, so they apply from the next message on.
    this.settings = { ...this.settings, ...changes };
    this.options.emit({ type: 'settings', settings: changes });
  }

  async close(): Promise<void> {
    await this.interrupt().catch(() => {});
    await this.rpc.request('thread/unsubscribe', { threadId: this.threadId }).catch(() => {});
    this.onClose();
    this.options.emit({ type: 'closed', error: null });
  }

  handleRequest(rpcId: RpcId, method: string, params: Params): void {
    const id = `codex-${rpcId}`;
    const entry = mapRequest(id, method, params, (itemId) => this.files.get(itemId) ?? []);
    if (!entry) {
      if (method === 'mcpServer/elicitation/request') this.rpc.respond(rpcId, { action: 'decline', content: null, _meta: null });
      else this.rpc.reject(rpcId, `Método não suportado: ${method}`);
      this.notice(`unsupported-${rpcId}`, 'info', 'O Codex pediu uma confirmação que o programa ainda não exibe. O pedido foi recusado.');
      return;
    }
    this.requests.set(id, { rpcId, entry });
    this.options.emit({ type: 'request', request: entry.request });
  }

  handleNotification(method: string, params: Params): void {
    const { emit } = this.options;
    switch (method) {
      case 'turn/started':
        this.turnId = (params.turn as { id: string }).id;
        emit({ type: 'turn-started' });
        break;
      case 'turn/completed': {
        const { id, error, status } = params.turn as { id: string; error: { message: string } | null; status: string };
        this.endedTurnId = id;
        this.turnId = null;
        this.requests.clear();
        if (status === 'failed') this.notice(`turn-${Date.now()}`, 'error', error?.message ?? 'A resposta terminou com erro.');
        emit({ type: 'turn-ended' });
        break;
      }
      case 'item/started':
      case 'item/completed': {
        const item = params.item as CodexItem;
        if (item.type === 'fileChange') this.files.set(item.id, mapFiles(item.changes));
        const mapped = mapItem(item);
        if (mapped) emit({ type: 'item', item: mapped });
        break;
      }
      case 'item/agentMessage/delta':
      case 'item/plan/delta':
        emit({ type: 'text', id: String(params.itemId), delta: String(params.delta) });
        break;
      case 'item/commandExecution/outputDelta':
        emit({ type: 'output', id: String(params.itemId), delta: String(params.delta) });
        break;
      case 'turn/plan/updated':
        emit({ type: 'plan', steps: mapPlan(params.plan as { step: string; status: string }[]) });
        break;
      case 'thread/tokenUsage/updated':
        emit({ type: 'usage', usage: mapUsage(params.tokenUsage as CodexTokenUsage) });
        break;
      case 'serverRequest/resolved': {
        const id = `codex-${String(params.requestId)}`;
        if (this.requests.delete(id)) emit({ type: 'request-closed', id });
        break;
      }
      case 'error':
        if (params.willRetry) this.notice(`retry-${String(params.turnId)}`, 'info', 'A conexão falhou. O Codex está tentando de novo.');
        break;
    }
  }

  handleExit(error: string): void {
    this.options.emit({ type: 'closed', error });
  }

  private notice(id: string, tone: 'info' | 'error', text: string): void {
    this.options.emit({ type: 'item', item: { kind: 'notice', id, tone, text } });
  }
}

interface CodexModel {
  id: string;
  displayName: string;
  description: string;
  hidden: boolean;
  isDefault: boolean;
  supportedReasoningEfforts: { reasoningEffort: string }[];
}

/** One `codex app-server` process serves every Codex conversation. */
export class CodexProvider implements AgentProvider {
  readonly id = 'codex' as const;
  private connection: Promise<CodexRpc> | null = null;
  private rpc: CodexRpc | null = null;
  private readonly sessions = new Map<string, CodexSession>();

  constructor(
    private readonly appVersion: string,
    private readonly onLimit: (limit: UsageLimit) => void,
  ) {}

  checkEnvironment() {
    return checkEnvironment(this.id);
  }

  async listModels(): Promise<ModelOption[]> {
    const rpc = await this.connect();
    const { data } = await rpc.request<{ data: CodexModel[] }>('model/list');
    return data
      .filter(({ hidden }) => !hidden)
      .map((model) => ({
        id: model.id,
        name: model.displayName,
        description: model.description,
        efforts: model.supportedReasoningEfforts.map(({ reasoningEffort }) => reasoningEffort),
        isDefault: model.isDefault,
      }));
  }

  async listCommands(cwd: string): Promise<AgentCommand[]> {
    const skills = await listSkills(await this.connect(), cwd);
    return [{ name: COMPACT, description: 'Resume a conversa para liberar contexto' }, ...skills.map(({ name, description }) => ({ name, description }))];
  }

  async listHistory(cwd: string) {
    return locateCli('codex') ? listCodexHistory(await this.connect(), cwd) : [];
  }

  async findHistory(nativeId: string) {
    return locateCli('codex') ? findCodexHistory(await this.connect(), nativeId) : null;
  }

  async readHistory(_cwd: string, nativeId: string) {
    return readCodexHistory(await this.connect(), nativeId);
  }

  async start(options: StartOptions): Promise<AgentSession> {
    const rpc = await this.connect();
    const { approvalPolicy, sandbox } = policyFor(options.settings.permission);
    const params = {
      cwd: options.cwd,
      approvalPolicy,
      sandbox,
      ...(options.settings.model && { model: options.settings.model }),
      ...(options.tools === false && (await withoutTools(rpc, options.cwd, options.servers))),
    };
    const [{ thread, model }, defaultModel] = await Promise.all([
      rpc.request<{ thread: { id: string }; model: string }>(
        options.resume ? 'thread/resume' : 'thread/start',
        options.resume ? { ...params, threadId: options.resume, excludeTurns: true } : params,
      ),
      this.defaultModel(rpc, options.cwd),
    ]);
    const session = new CodexSession(rpc, thread.id, defaultModel ?? model, options, () => this.sessions.delete(thread.id));
    this.sessions.set(thread.id, session);
    return session;
  }

  dispose(): void {
    this.rpc?.stop();
  }

  /** The model in the user's configuration for this folder or, without one, the account's default. */
  private async defaultModel(rpc: CodexRpc, cwd: string): Promise<string | null> {
    try {
      const { config } = await rpc.request<{ config: { model: string | null } }>('config/read', { cwd });
      return config.model ?? (await this.listModels()).find(({ isDefault }) => isDefault)?.id ?? null;
    } catch {
      return null;
    }
  }

  private connect(): Promise<CodexRpc> {
    this.connection ??= this.open().catch((error: unknown) => {
      this.connection = null;
      throw error;
    });
    return this.connection;
  }

  private async open(): Promise<CodexRpc> {
    const launch = locateCli('codex');
    if (!launch) throw new Error('O CLI do Codex não foi encontrado.');
    const rpc = new CodexRpc(launch, {
      notification: (method, params) => this.route(method, params),
      request: (id, method, params) => {
        const session = this.sessions.get(String(params.threadId));
        if (session) session.handleRequest(id, method, params);
        else rpc.reject(id, 'Conversa desconhecida.');
      },
      exit: (error) => {
        this.connection = null;
        this.rpc = null;
        const open = [...this.sessions.values()];
        this.sessions.clear();
        for (const session of open) session.handleExit(error);
      },
    });
    this.rpc = rpc;
    await rpc.request('initialize', {
      clientInfo: { name: 'ia-desktop', title: 'IA Desktop', version: this.appVersion },
      // Plan mode, which is what lets Codex ask questions, is behind this flag.
      capabilities: { experimentalApi: true, requestAttestation: false },
    });
    rpc.notify('initialized');
    return rpc;
  }

  private route(method: string, params: Params): void {
    if (method === 'account/rateLimits/updated') {
      for (const limit of mapLimits(params.rateLimits as CodexRateLimits)) this.onLimit(limit);
      return;
    }
    this.sessions.get(String(params.threadId))?.handleNotification(method, params);
  }
}
