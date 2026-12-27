import { describe, expect, it, vi } from 'vitest';
import { ask } from '@platform/main/ask';
import type { AgentProvider, AgentSession, StartOptions } from '@platform/main/providers/types';
import type { SessionEvent } from '@platform/shared/session';

function setup(play: (emit: (event: SessionEvent) => void, session: AgentSession) => void) {
  let options!: StartOptions;
  const session: AgentSession = {
    send: vi.fn(async () => setTimeout(() => play(options.emit, session), 0) as unknown as void),
    answer: vi.fn(), interrupt: vi.fn(async () => {}), updateSettings: vi.fn(async () => {}), close: vi.fn(async () => {}),
  };
  const provider = { start: vi.fn(async (given: StartOptions) => ((options = given), session)) } as unknown as AgentProvider;
  return { session, provider, options: () => options };
}
const usage = { input: 5, cached: 0, output: 2, contextUsed: null, contextWindow: null, costUsd: null };

describe('uma pergunta', () => {
  it('junta a resposta, conta o uso e encerra', async () => {
    const { session, provider, options } = setup((emit) => {
      emit({ type: 'text', id: 'a', delta: 'Azul' });
      emit({ type: 'text', id: 'a', delta: ' claro' });
      emit({ type: 'usage', usage });
      emit({ type: 'turn-ended' });
    });
    const seen: string[] = [];
    const answer = await ask(provider, { cwd: 'C:\\vazia', prompt: 'Cor?', settings: { model: 'm' }, onText: (text) => seen.push(text) });
    expect(answer).toMatchObject({ text: 'Azul claro', usage, error: null });
    expect(seen).toEqual(['Azul', 'Azul claro']);
    // Only reads, unless it is told otherwise.
    expect(options().settings).toEqual({ model: 'm', effort: null, permission: 'plan' });
    expect(options()).not.toHaveProperty('tools');
    expect(session.close).toHaveBeenCalled();
    await ask(provider, { cwd: '.', prompt: 'x', tools: false });
    expect(options().tools).toBe(false);
    expect(options()).not.toHaveProperty('servers');
    const servers = { app: { command: 'link', args: [] } };
    await ask(provider, { cwd: '.', prompt: 'x', tools: false, servers });
    expect(options()).toMatchObject({ tools: false, servers });
  });

  it('recusa o que a IA pedir no caminho', async () => {
    const { session, provider } = setup((emit) => {
      emit({ type: 'request', request: { id: 'r', reason: null, kind: 'command', command: 'rm', input: false, decisions: ['allow', 'deny'], grants: [] } });
      emit({ type: 'request', request: { id: 'q', reason: null, kind: 'question', questions: [] } });
      setTimeout(() => {
        emit({ type: 'item', item: { kind: 'assistant', id: 'a', text: 'Sem o comando' } });
        emit({ type: 'turn-ended' });
      }, 5);
    });
    expect((await ask(provider, { cwd: '.', prompt: 'x' })).text).toBe('Sem o comando');
    expect(session.answer).toHaveBeenCalledWith('r', expect.objectContaining({ decision: 'deny' }));
    expect(session.answer).toHaveBeenCalledWith('q', { kind: 'answers', answers: {} });
  });

  it('diz por que não respondeu, e para quando mandam', async () => {
    const failed = setup((emit) => {
      emit({ type: 'item', item: { kind: 'notice', id: 'n', tone: 'error', text: 'Limite atingido' } });
      emit({ type: 'turn-ended' });
    });
    await expect(ask(failed.provider, { cwd: '.', prompt: 'x' })).rejects.toThrow('Limite atingido');

    // What had already arrived is kept, and said not to be all of it.
    const cut = setup((emit) => {
      emit({ type: 'text', id: 'a', delta: 'Metade' });
      emit({ type: 'item', item: { kind: 'notice', id: 'n', tone: 'error', text: 'Limite atingido' } });
      emit({ type: 'turn-ended' });
    });
    expect(await ask(cut.provider, { cwd: '.', prompt: 'x' })).toMatchObject({ text: 'Metade', error: 'Limite atingido' });

    const gone = setup((emit) => emit({ type: 'closed', error: 'caiu' }));
    await expect(ask(gone.provider, { cwd: '.', prompt: 'x' })).rejects.toThrow('caiu');

    // Given up on while the CLI was still starting.
    const starting = setup(() => {});
    const early = new AbortController();
    vi.mocked(starting.provider.start).mockImplementation(async () => (early.abort(new Error('desistiu')), starting.session));
    await expect(ask(starting.provider, { cwd: '.', prompt: 'x', signal: early.signal })).rejects.toThrow('desistiu');
    expect(starting.session.send).not.toHaveBeenCalled();
    expect(starting.session.close).toHaveBeenCalled();

    const slow = setup(() => {});
    const control = new AbortController();
    const waiting = ask(slow.provider, { cwd: '.', prompt: 'x', signal: control.signal });
    setTimeout(() => control.abort(new Error('parado')), 10);
    await expect(waiting).rejects.toThrow('parado');
    expect(slow.session.interrupt).toHaveBeenCalled();
    expect(slow.session.close).toHaveBeenCalled();
  });
});
