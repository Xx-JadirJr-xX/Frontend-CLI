import { mkdir, rm } from 'node:fs/promises';
import type { AgentProvider, AgentSession } from '@platform/main/providers/types';
import { runLauncher } from '@platform/main/app/agent-launcher';
import { AGENT_SERVER } from '@platform/shared/agent';
import { applyEvent, type SessionEvent, type SessionSnapshot, type TimelineItem } from '@platform/shared/session';
import type { AgentChat, AiChoice, ChatLine } from '@tool/shared/ipc';
import { ACTIONS, type ActionName } from './actions';

/** Text comes one word at a time. */
const TELL_EVERY = 120;

function lineOf(item: TimelineItem): ChatLine | null {
  if (item.kind === 'tool') {
    const name = /designer_review_(\w+)/.exec(item.title)?.[1] ?? '';
    const title = Object.hasOwn(ACTIONS, name) ? ACTIONS[name as ActionName].title : 'Esperar o resultado';
    return { id: item.id, kind: 'action', text: title, state: item.status === 'running' ? 'running' : item.status === 'ok' ? 'ok' : 'failed' };
  }
  if (item.kind === 'reasoning') return null;
  if (item.kind === 'notice') return item.tone === 'error' ? { id: item.id, kind: 'error', text: item.text } : null;
  return item.text ? { id: item.id, kind: item.kind, text: item.text } : null;
}

/**
 * The conversation with the agent that leads a review. It is the CLI of the user, and all it has is
 * the connection to this tool: no files, no commands and no other servers.
 */
export class ReviewChat {
  private session: AgentSession | null = null;
  private snapshot: SessionSnapshot;
  private timer: NodeJS.Timeout | null = null;
  private isClosed = false;

  constructor(
    readonly projectId: string,
    { provider, model, effort }: AiChoice,
    private readonly folder: string,
    private readonly tell: (chat: AgentChat) => void,
  ) {
    this.snapshot = { id: 'review', provider, cwd: folder, project: folder, worktree: null, origin: null, title: '', nativeId: null, settings: { model, effort, permission: 'ask' }, running: true, closed: false, items: [], requests: [], plan: [], usage: null, seq: 0 };
  }

  get state(): AgentChat {
    const { running, closed, items } = this.snapshot;
    return { projectId: this.projectId, running, closed: closed || this.isClosed, lines: items.map(lineOf).filter((line) => line !== null).slice(-300) };
  }

  get hasBegun(): boolean {
    return this.session !== null;
  }

  /** `launcher` is what the CLI runs to reach the tools, and `ticket` what this tool lets it in with. */
  async start(provider: AgentProvider, launcher: string, ticket: string, prompt: string): Promise<void> {
    await mkdir(this.folder, { recursive: true });
    const [command, ...args] = runLauncher(launcher);
    const session = await provider.start({
      cwd: this.folder,
      settings: this.snapshot.settings,
      tools: false,
      servers: { [AGENT_SERVER]: { command, args: [...args, '--ticket', ticket] } },
      emit: (event) => this.onEvent(event),
    });
    if (this.isClosed) return void (await session.close());
    this.session = session;
    await session.send(prompt, []);
  }

  private onEvent(event: SessionEvent): void {
    // It has nothing to ask permission for: what it may do is decided here, action by action.
    if (event.type === 'request') {
      const { id, kind } = event.request;
      queueMicrotask(() => this.session?.answer(id, kind === 'question' ? { kind: 'answers', answers: {} } : { kind: 'decision', decision: 'deny', message: 'Use só as ações da Designer Review.' }));
      return;
    }
    this.snapshot = applyEvent(this.snapshot, event);
    this.timer ??= setTimeout(() => {
      this.timer = null;
      if (!this.isClosed) this.tell(this.state);
    }, TELL_EVERY);
  }

  async send(text: string): Promise<void> {
    if (!this.session || this.snapshot.closed) throw new Error('A conversa terminou. Comece a revisão de novo.');
    this.onEvent({ type: 'item', item: { kind: 'user', id: `user-${Date.now()}`, text } });
    await this.session.send(text, []);
  }

  async stop(): Promise<void> {
    if (this.snapshot.running) await this.session?.interrupt();
  }

  async close(): Promise<void> {
    if (this.isClosed) return;
    this.isClosed = true;
    await this.session?.close().catch(() => {});
    await rm(this.folder, { recursive: true, force: true }).catch(() => {});
  }
}

export const promptFor = (projectId: string, note: string) =>
  [
    `Revise a aplicação inteira contra o protótipo, na revisão ${projectId} da Designer Review. Use só as ações da Designer Review.`,
    [
      '1. Comece com `start_audit` e leia a revisão com `review`.',
      '2. Para cada tela do protótipo, abra a aplicação, chegue ao mesmo estado que o protótipo mostra e guarde os passos. Se a tela já tem passos que funcionam, não os troque.',
      '3. Compare as telas prontas. Leia as diferenças com `result`, veja as imagens com `picture` quando precisar, e diga com `opine` o que é defeito e o que é só outro conteúdo, como nomes e datas de exemplo.',
      '4. Uma tela que não existe na aplicação, ou que você não conseguiu alcançar, é marcada com `mark` e o motivo. Procure de verdade antes.',
      '5. Confira com `coverage` se não falta nenhuma e termine com `finish`, com um resumo para o usuário: o que está pior, o que se repete em várias telas e o que não foi verificado.',
    ].join('\n'),
    'Se algo precisar do usuário, como entrar na conta, peça com `ask_user` no campo, ou pare e explique. Entre as etapas, diga em uma frase o que está fazendo. Responda em português do Brasil.',
    ...(note ? [`O usuário acrescentou: ${note}`] : []),
  ].join('\n\n');
