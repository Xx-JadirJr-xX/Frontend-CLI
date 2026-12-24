import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it, vi } from 'vitest';
import type { AgentProvider, AgentSession } from '@platform/main/providers/types';
import { ReviewChat } from '../src/main/agent/chat';

it('interrompida enquanto a IA ainda abre, a conversa nunca começa', async () => {
  let ready = (_: AgentSession) => {};
  const session = { send: vi.fn(async () => {}), close: vi.fn(async () => {}), interrupt: vi.fn(async () => {}) };
  const start = vi.fn(() => new Promise<AgentSession>((done) => (ready = done)));
  const chat = new ReviewChat('p', { provider: 'codex', model: null, effort: null }, await mkdtemp(join(tmpdir(), 'designer-review-chat-')), () => {});
  const started = chat.start({ start } as unknown as AgentProvider, 'link.cmd', 'bilhete', 'Revise');
  await vi.waitFor(() => expect(start).toHaveBeenCalled());
  expect(chat.hasBegun).toBe(false);
  await chat.close();
  ready(session as unknown as AgentSession);
  await started;
  expect(session.send).not.toHaveBeenCalled();
  expect(session.close).toHaveBeenCalledOnce();
});
