import type { SDKMessage } from '@anthropic-ai/claude-agent-sdk';
import { describe, expect, it, vi } from 'vitest';
import type { PendingRequest, SessionEvent, UsageLimit } from '@platform/shared/session';
import { ClaudeMapper } from '@platform/main/providers/claude/mapper';
import { buildRequest, buildResult, PermissionGate } from '@platform/main/providers/claude/permissions';

function map(...messages: object[]) {
  const events: SessionEvent[] = [];
  const limits: UsageLimit[] = [];
  const mapper = new ClaudeMapper({ event: (event) => events.push(event), limit: (limit) => limits.push(limit) });
  for (const message of messages) mapper.handle({ parent_tool_use_id: null, ...message } as unknown as SDKMessage);
  return { events, limits, items: events.filter((event) => event.type === 'item').map(({ item }) => item) };
}
const stream = (event: object) => ({ type: 'stream_event', event });
const assistant = (content: object[], usage = {}) => ({ type: 'assistant', message: { id: 'm1', content, usage } });
const result = (extra: object = {}) => ({
  type: 'result', subtype: 'success', uuid: 'u', is_error: false, result: '', total_cost_usd: 0.01, modelUsage: {}, ...extra,
});

describe('ClaudeMapper', () => {
  it('o texto transmitido e a mensagem completa são o mesmo item', () => {
    const { items } = map(
      stream({ type: 'message_start', message: { id: 'm1' } }),
      stream({ type: 'content_block_start', index: 0, content_block: { type: 'thinking' } }),
      stream({ type: 'content_block_start', index: 1, content_block: { type: 'text' } }),
      stream({ type: 'content_block_delta', index: 1, delta: { type: 'text_delta', text: 'Oi' } }),
      // Each completed block arrives as its own message with the same id.
      assistant([{ type: 'thinking', thinking: 'hm' }]),
      assistant([{ type: 'text', text: 'Oi' }]),
    );
    expect(new Set(items.map(({ id }) => id))).toEqual(new Set(['m1:0', 'm1:1']));
    expect(items.at(-1)).toEqual({ kind: 'assistant', id: 'm1:1', text: 'Oi' });
  });

  it('liga o resultado à ferramenta e mostra a edição como diff', () => {
    const { items } = map(
      assistant([{ type: 'tool_use', id: 't', name: 'Edit', input: { file_path: 'a.ts', old_string: 'um', new_string: 'dois' } }]),
      { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 't', content: [{ type: 'text', text: 'ok' }] }] } },
    );
    expect(items).toMatchObject([
      { status: 'running', tool: 'edit', files: [{ path: 'a.ts', diff: '@@\n-um\n+dois' }] },
      { status: 'ok', output: 'ok' },
    ]);
  });

  it('não mistura mensagens de subagentes', () => {
    expect(map({ ...assistant([{ type: 'text', text: 'interno' }]), parent_tool_use_id: 'x' }).items).toEqual([]);
  });

  it('inclui o cache na entrada e soma todos os modelos', () => {
    const model = { inputTokens: 10, cacheReadInputTokens: 100, cacheCreationInputTokens: 5, outputTokens: 7, contextWindow: 200_000 };
    const { events } = map(
      assistant([], { input_tokens: 10, cache_read_input_tokens: 100, cache_creation_input_tokens: 5, output_tokens: 7 }),
      result({ modelUsage: { a: model, b: { ...model, inputTokens: 1, cacheReadInputTokens: 0, contextWindow: 1000 } } }),
    );
    expect(events.find((event) => event.type === 'usage')).toEqual({
      type: 'usage',
      usage: { input: 121, cached: 100, output: 14, contextUsed: 122, contextWindow: 200_000, costUsd: 0.01 },
    });
  });

  it('mostra erros, mas não quando foi o usuário que interrompeu', () => {
    expect(map(result({ is_error: true, result: 'Sem crédito' })).items).toMatchObject([{ tone: 'error', text: 'Sem crédito' }]);
    const aborted = map(result({ subtype: 'error_during_execution', is_error: true, errors: ['x'], terminal_reason: 'aborted_streaming' }));
    expect(aborted.items).toEqual([]);
    expect(aborted.events.at(-1)).toEqual({ type: 'turn-ended' });
  });

  it('acompanha as tarefas do agente', () => {
    const { events } = map(
      assistant([{ type: 'tool_use', id: 'c', name: 'TaskCreate', input: { subject: 'Testar' } }]),
      { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 'c', content: '' }] }, tool_use_result: { task: { id: '1' } } },
      assistant([{ type: 'tool_use', id: 'u', name: 'TaskUpdate', input: { taskId: '1', status: 'completed' } }]),
    );
    expect(events.at(-1)).toEqual({ type: 'plan', steps: [{ text: 'Testar', status: 'done' }] });
  });

  it('informa o limite do plano em porcentagem', () => {
    const { limits } = map({ type: 'rate_limit_event', rate_limit_info: { rateLimitType: 'five_hour', utilization: 0.42, resetsAt: 9 } });
    expect(limits).toEqual([{ label: '5 horas', usedPercent: 42, resetsAt: 9 }]);
  });
});

describe('permissões do Claude', () => {
  const question = { questions: [{ question: 'Qual cor?', header: 'Cor', options: [{ label: 'Azul', description: '' }], multiSelect: true }] };

  it('devolve as perguntas junto com as respostas', () => {
    expect(buildRequest('1', 'AskUserQuestion', question, null, false)).toMatchObject({ kind: 'question', questions: [{ id: 'Qual cor?', multiple: true }] });
    expect(buildResult({ kind: 'answers', answers: { 'Qual cor?': ['Azul', 'Verde'] } }, question, [])).toEqual({
      behavior: 'allow',
      updatedInput: { ...question, answers: { 'Qual cor?': 'Azul, Verde' } },
    });
  });

  it('"permitir nesta conversa" nunca grava nas configurações do usuário', () => {
    const suggestion = { type: 'addRules', rules: [], behavior: 'allow', destination: 'userSettings' } as const;
    expect(buildResult({ kind: 'decision', decision: 'allow-session' }, {}, [suggestion as never])).toMatchObject({
      updatedPermissions: [{ destination: 'session' }],
    });
    expect(buildResult({ kind: 'decision', decision: 'allow' }, {}, [suggestion as never])).not.toHaveProperty('updatedPermissions');
  });

  it('segura o agente até a resposta e libera ao interromper', async () => {
    const opened: PendingRequest[] = [];
    const closed = vi.fn();
    const gate = new PermissionGate((request) => opened.push(request), closed);
    const abort = new AbortController();
    const ask = () => gate.canUseTool('Bash', { command: 'ls' }, { signal: abort.signal, toolUseID: 't' } as never);
    const first = ask();
    gate.answer(opened[0]!.id, { kind: 'decision', decision: 'deny', message: 'use dir' });
    await expect(first).resolves.toEqual({ behavior: 'deny', message: 'use dir' });
    const second = ask();
    abort.abort();
    await expect(second).resolves.toMatchObject({ behavior: 'deny' });
    expect(closed).toHaveBeenCalledTimes(2);
  });
});
