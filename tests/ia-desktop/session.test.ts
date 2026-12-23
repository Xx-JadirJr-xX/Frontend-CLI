import { describe, expect, it, vi } from 'vitest';
import { applyEvent, clipOutput, MAX_OUTPUT, sessionStatus, type PendingRequest, type SessionEvent, type SessionSnapshot, type ToolItem } from '@platform/shared/session';
import { notice } from '@tools/ia-desktop/main/notifications';
import type { AgentSession, StartOptions } from '@platform/main/providers/types';
import { SessionManager, titleFrom } from '@tools/ia-desktop/main/sessions/manager';

const empty: SessionSnapshot = {
  id: 's', provider: 'codex', cwd: 'C:\\p', project: 'C:\\p', worktree: null, origin: null, title: 't', nativeId: null, running: false, closed: false,
  settings: { model: null, effort: null, permission: 'ask' }, items: [], requests: [], plan: [], usage: null, seq: 0,
};
const run = (...events: SessionEvent[]) => events.reduce(applyEvent, empty);
const tool: ToolItem = { kind: 'tool', id: 't1', tool: 'command', title: 'ls', status: 'running', output: '', files: [] };

describe('applyEvent', () => {
  it('junta o texto transmitido e o substitui pela versão final', () => {
    const streaming = run(
      { type: 'item', item: { kind: 'assistant', id: 'a', text: '' } },
      { type: 'text', id: 'a', delta: 'Olá' },
      { type: 'text', id: 'a', delta: ' mundo' },
    );
    expect(streaming.items).toEqual([{ kind: 'assistant', id: 'a', text: 'Olá mundo' }]);
    expect(applyEvent(streaming, { type: 'item', item: { kind: 'assistant', id: 'a', text: 'Final' } }).items).toHaveLength(1);
  });

  it('não altera o estado anterior', () => {
    const before = run({ type: 'item', item: { ...tool } });
    applyEvent(before, { type: 'turn-ended' });
    expect(before.items[0]).toMatchObject({ status: 'running' });
  });

  it('o fim do turno descarta pedidos e ações em aberto', () => {
    const ended = run(
      { type: 'turn-started' },
      { type: 'item', item: { ...tool } },
      { type: 'request', request: { id: 'r', kind: 'command', command: 'ls', input: false, reason: null, decisions: ['allow', 'deny'], grants: [] } },
      { type: 'turn-ended' },
    );
    expect(ended).toMatchObject({ running: false, requests: [], items: [{ status: 'stopped' }] });
  });

  it('esperar o usuário tem prioridade sobre estar trabalhando', () => {
    const request: PendingRequest = { id: 'r', kind: 'plan', plan: '', reason: null, decisions: ['allow', 'deny'], grants: [] };
    expect(sessionStatus({ running: true, closed: false, requests: [request] })).toBe('waiting');
    expect(sessionStatus({ running: true, closed: true, requests: [request] })).toBe('closed');
  });

  it('limita saídas longas ao final', () => {
    const clipped = clipOutput(`${'a'.repeat(MAX_OUTPUT)}fim`);
    expect(clipped.endsWith('fim')).toBe(true);
    expect(clipped.length).toBeLessThan(MAX_OUTPUT + 30);
  });
});

describe('SessionManager', () => {
  function setup(agent: Partial<AgentSession> = {}, beforeWork?: () => Promise<void>) {
    let emit!: StartOptions['emit'];
    const session: AgentSession = {
      send: vi.fn(async () => {}), answer: vi.fn(), interrupt: vi.fn(async () => {}),
      updateSettings: vi.fn(async () => {}), close: vi.fn(async () => {}), ...agent,
    };
    const provider = {
      id: 'codex' as const, checkEnvironment: vi.fn(), listModels: vi.fn(), dispose: vi.fn(), listHistory: vi.fn(), findHistory: vi.fn(), listCommands: vi.fn(),
      readHistory: vi.fn(async (): Promise<SessionEvent[]> => [{ type: 'item', item: { kind: 'user', id: 'h', text: 'antes' } }]),
      start: vi.fn(async (options: StartOptions) => ((emit = options.emit), session)),
    };
    const broadcast = vi.fn();
    const recordUsage = vi.fn();
    const onStatus = vi.fn();
    const manager = new SessionManager({ providers: { claude: provider as never, codex: provider }, broadcast, recordUsage, onStatus, ...(beforeWork && { beforeWork }) });
    const create = () => manager.create({ provider: 'codex', cwd: 'C:\\copia', project: 'C:\\p', worktree: null, origin: null, attachments: [], settings: empty.settings, prompt: 'Oi\nmais' });
    return { manager, create, session, provider, broadcast, recordUsage, onStatus, emit: (event: SessionEvent) => emit(event) };
  }

  it('junta trechos de texto em um único envio, na ordem certa', async () => {
    const { create, manager, broadcast, emit } = setup();
    const { id } = await create();
    broadcast.mockClear();
    emit({ type: 'item', item: { kind: 'assistant', id: 'a', text: '' } });
    for (const delta of ['a', 'b', 'c']) emit({ type: 'text', id: 'a', delta });
    emit({ type: 'turn-ended' });
    expect(broadcast.mock.calls.map(([, , event]) => event.type)).toEqual(['item', 'text', 'turn-ended']);
    expect(manager.list().find((s) => s.id === id)!.items.at(-1)).toMatchObject({ text: 'abc' });
  });

  it('não deixa uma conversa para trás quando o início falha', async () => {
    const { create, manager, session } = setup({ send: async () => Promise.reject(new Error('sem rede')) });
    await expect(create()).rejects.toThrow('sem rede');
    expect(manager.list()).toEqual([]);
    expect(session.close).toHaveBeenCalled();
  });

  it('ignora eventos que chegam depois do fechamento', async () => {
    const { create, manager, recordUsage, emit } = setup();
    const { id } = await create();
    emit({ type: 'native-id', id: 'n' });
    await manager.close(id);
    emit({ type: 'usage', usage: { input: 1, cached: 0, output: 1, contextUsed: null, contextWindow: null, costUsd: null } });
    expect(recordUsage).not.toHaveBeenCalled();
    await expect(manager.send(id, 'x')).rejects.toThrow('não está mais aberta');
  });

  it('encerra os processos mesmo quando um CLI não responde', async () => {
    const { create, manager, provider } = setup({ close: () => new Promise(() => {}) });
    await create();
    await manager.dispose(20);
    // The CLIs are of the whole program, which closes them after every tool.
    expect(provider.dispose).not.toHaveBeenCalled();
  });

  const past = { provider: 'codex' as const, cwd: 'C:\\p', project: 'C:\\p', worktree: null, settings: empty.settings, title: 'antiga', nativeId: 'n1' };

  it('abrir o histórico não inicia o CLI; escrever retoma a mesma conversa', async () => {
    const { manager, provider, session } = setup();
    const [first, second] = await Promise.all([manager.openHistory(past), manager.openHistory(past)]);
    expect(first.id).toBe(second.id);
    expect(first.items).toMatchObject([{ text: 'antes' }]);
    expect(provider.start).not.toHaveBeenCalled();
    await manager.updateSettings(first.id, { permission: 'edits' });
    await Promise.all([manager.send(first.id, 'um'), manager.send(first.id, 'dois')]);
    expect(provider.start).toHaveBeenCalledOnce();
    expect(provider.start.mock.calls[0]![0]).toMatchObject({ resume: 'n1', settings: { permission: 'edits' } });
    expect(session.send).toHaveBeenCalledTimes(2);
  });

  it('aplica a permissão escolhida enquanto o CLI ainda iniciava, antes da mensagem', async () => {
    const calls: string[] = [];
    const { manager, provider, session } = setup({
      updateSettings: vi.fn(async (changes) => void calls.push(`permissão ${changes.permission}`)),
      send: vi.fn(async () => void calls.push('mensagem')),
    });
    let ready!: () => void;
    provider.start.mockImplementationOnce(() => new Promise((resolve) => (ready = () => resolve(session))));
    const { id } = await manager.openHistory({ ...past, settings: { ...past.settings, permission: 'edits' } });
    const sending = manager.send(id, 'vai');
    await vi.waitFor(() => expect(provider.start).toHaveBeenCalled());
    await manager.updateSettings(id, { permission: 'ask' });
    ready();
    await sending;
    expect(calls).toEqual(['permissão ask', 'mensagem']);
  });

  it('registra o uso no projeto, mesmo quando a conversa trabalha em uma cópia', async () => {
    const { create, recordUsage, emit } = setup();
    await create();
    emit({ type: 'native-id', id: 'n' });
    emit({ type: 'usage', usage: { input: 1, cached: 0, output: 1, contextUsed: null, contextWindow: null, costUsd: null } });
    expect(recordUsage.mock.calls[0]![0]).toMatchObject({ cwd: 'C:\\p' });
  });

  it('avisa cada mudança de estado uma única vez', async () => {
    const { create, onStatus, emit } = setup();
    await create();
    emit({ type: 'turn-started' });
    emit({ type: 'turn-started' });
    emit({ type: 'request', request: { id: 'r', kind: 'plan', plan: '', reason: null, decisions: ['allow'], grants: [] } });
    emit({ type: 'turn-ended' });
    expect(onStatus.mock.calls.map(([, before, after]) => `${before}>${after}`)).toEqual(['idle>running', 'running>waiting', 'waiting>idle']);
    expect(notice({ provider: 'claude', title: 'Frete' }, 'running', 'waiting')).toEqual({ title: 'Claude precisa de você', body: 'Frete' });
    expect(notice({ provider: 'claude', title: 'Frete' }, 'idle', 'running')).toBeNull();
  });

  it('conta como ativa desde o envio, e não envia quando a pasta está ocupada', async () => {
    let busy = false;
    let seen = 0;
    const { create, manager, session } = setup({}, async () => {
      seen = manager.active().length;
      if (busy) throw new Error('ocupada');
    });
    const { id } = await create();
    expect(seen).toBe(1);
    expect(manager.active()).toEqual([]);
    busy = true;
    await expect(manager.send(id, 'x')).rejects.toThrow('ocupada');
    expect(session.send).toHaveBeenCalledOnce();
    expect(manager.active()).toEqual([]);
  });

  it('não deixa na conversa uma mensagem que o CLI recusou', async () => {
    const { create, manager, session } = setup();
    const { id } = await create();
    vi.mocked(session.send).mockRejectedValueOnce(new Error('recusada'));
    await expect(manager.send(id, 'segunda')).rejects.toThrow('recusada');
    expect(manager.get(id).items).toMatchObject([{ text: 'Oi\nmais' }]);
  });

  it('só avisa que uma conversa parou quando não foi o usuário que a encerrou', async () => {
    const { create, onStatus, emit } = setup();
    await create();
    emit({ type: 'closed', error: null });
    expect(onStatus).not.toHaveBeenCalled();
    emit({ type: 'turn-started' });
    emit({ type: 'closed', error: 'caiu' });
    expect(onStatus.mock.calls.at(-1)!.slice(1)).toEqual(['running', 'closed']);
  });

  it('retoma depois que o processo caiu', async () => {
    const { create, manager, provider, emit } = setup();
    const { id } = await create();
    emit({ type: 'native-id', id: 'n2' });
    emit({ type: 'closed', error: 'caiu' });
    expect(manager.list()[0]!.closed).toBe(true);
    await manager.send(id, 'de novo');
    expect(provider.start.mock.calls[1]![0]).toMatchObject({ resume: 'n2' });
    emit({ type: 'turn-started' });
    expect(manager.list()[0]!.closed).toBe(false);
  });

  it('usa a primeira linha do pedido como título', () => {
    expect(titleFrom('  Corrigir frete\ndetalhes')).toBe('Corrigir frete');
    expect(titleFrom('x'.repeat(80))).toHaveLength(60);
  });
});
