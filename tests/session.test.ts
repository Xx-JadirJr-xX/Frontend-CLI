import { describe, expect, it, vi } from 'vitest';
import { applyEvent, clipOutput, MAX_OUTPUT, sessionStatus, type PendingRequest, type SessionEvent, type SessionSnapshot, type ToolItem } from '@shared/session';
import type { AgentSession, StartOptions } from '../src/main/providers/types';
import { SessionManager, titleFrom } from '../src/main/sessions/manager';

const empty: SessionSnapshot = {
  id: 's', provider: 'codex', cwd: 'C:\\p', title: 't', nativeId: null, running: false, closed: false,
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
  function setup(agent: Partial<AgentSession> = {}) {
    let emit!: StartOptions['emit'];
    const session: AgentSession = {
      send: vi.fn(async () => {}), answer: vi.fn(), interrupt: vi.fn(async () => {}),
      updateSettings: vi.fn(async () => {}), close: vi.fn(async () => {}), ...agent,
    };
    const provider = {
      id: 'codex' as const, checkEnvironment: vi.fn(), listModels: vi.fn(), dispose: vi.fn(),
      start: vi.fn(async (options: StartOptions) => ((emit = options.emit), session)),
    };
    const broadcast = vi.fn();
    const recordUsage = vi.fn();
    const manager = new SessionManager({ providers: { claude: provider as never, codex: provider }, broadcast, recordUsage });
    const create = () => manager.create({ provider: 'codex', cwd: 'C:\\p', settings: empty.settings, prompt: 'Oi\nmais' });
    return { manager, create, session, provider, broadcast, recordUsage, emit: (event: SessionEvent) => emit(event) };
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
    expect(provider.dispose).toHaveBeenCalled();
  });

  it('usa a primeira linha do pedido como título', () => {
    expect(titleFrom('  Corrigir frete\ndetalhes')).toBe('Corrigir frete');
    expect(titleFrom('x'.repeat(80))).toHaveLength(60);
  });
});
