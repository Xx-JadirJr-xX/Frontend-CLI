import type { Attachment, PendingRequest, SessionSettings, TokenUsage } from '@platform/shared/session';
import type { AgentProvider, StartOptions } from './providers/types';

export interface Question {
  /** Where the agent runs. It may read what is there, unless `permission` lets it do more. */
  cwd: string;
  prompt: string;
  attachments?: Attachment[];
  settings?: Partial<SessionSettings>;
  /** false when the answer needs nothing but the question. The agent cannot even read files then. */
  tools?: false;
  /** With `tools: false`, servers of tools (MCP) of the app itself, which are all that the agent then has. */
  servers?: StartOptions['servers'];
  /** The answer so far, each time it grows. */
  onText?: (text: string) => void;
  signal?: AbortSignal;
}

export interface Answer {
  text: string;
  usage: TokenUsage | null;
  /** How long it took, in milliseconds. */
  took: number;
  /** Why the text stops short, when the agent failed after it had begun to answer. */
  error: string | null;
}

/**
 * One question and its answer, for tools that need an AI but not a conversation. Whatever the agent
 * asks for on the way is refused: there is nobody looking to decide.
 */
export async function ask(provider: AgentProvider, { cwd, prompt, attachments = [], settings, tools, servers, onText, signal }: Question): Promise<Answer> {
  signal?.throwIfAborted();
  const started = Date.now();
  let usage: TokenUsage | null = null;
  const texts = new Map<string, string>();
  const text = () => [...texts.values()].join('\n\n').trim();
  const { promise, resolve, reject } = Promise.withResolvers<void>();
  // Rejects before anyone waits for it when the start itself fails.
  promise.catch(() => {});
  const refused: PendingRequest[] = [];
  let failure: string | null = null;
  const session = await provider.start({
    cwd,
    settings: { model: null, effort: null, permission: 'plan', ...settings },
    ...(tools === false && { tools, ...(servers && { servers }) }),
    emit(event) {
      if (event.type === 'text') texts.set(event.id, (texts.get(event.id) ?? '') + event.delta);
      else if (event.type === 'item' && event.item.kind === 'assistant') texts.set(event.item.id, event.item.text);
      else if (event.type === 'item' && event.item.kind === 'notice' && event.item.tone === 'error') failure = event.item.text;
      else if (event.type === 'request') refused.push(event.request);
      else if (event.type === 'usage') usage = event.usage;
      else if (event.type === 'turn-ended') resolve();
      else if (event.type === 'closed') reject(new Error(event.error ?? 'A IA parou de responder.'));
      if (event.type === 'text' || event.type === 'item') onText?.(text());
      // After the provider has finished telling about the request.
      if (event.type === 'request') queueMicrotask(() => refuse());
    },
  });
  const refuse = () => {
    for (const { id, kind } of refused.splice(0)) {
      session.answer(id, kind === 'question' ? { kind: 'answers', answers: {} } : { kind: 'decision', decision: 'deny', message: 'Responda sem usar esta ferramenta.' });
    }
  };
  const stop = () => reject(signal!.reason);
  signal?.addEventListener('abort', stop, { once: true });
  try {
    // It may have been given up on while the session was starting.
    signal?.throwIfAborted();
    await session.send(prompt, attachments);
    await promise;
    if (!text() && failure) throw new Error(failure);
    return { text: text(), usage, took: Date.now() - started, error: failure };
  } finally {
    signal?.removeEventListener('abort', stop);
    if (signal?.aborted) await session.interrupt().catch(() => {});
    await session.close().catch(() => {});
  }
}
