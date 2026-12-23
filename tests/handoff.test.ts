import { describe, expect, it } from 'vitest';
import type { SessionSnapshot, TimelineItem } from '@shared/session';
import { handoffPrompt, reviewReply } from '../src/renderer/src/session/handoff';

const items: TimelineItem[] = [
  { kind: 'user', id: '1', text: 'Corrija o frete' },
  { kind: 'tool', id: '2', tool: 'edit', title: 'a.ts', status: 'ok', output: '', files: [{ path: 'a.ts', kind: 'update', diff: '' }] },
  { kind: 'tool', id: '3', tool: 'edit', title: 'b.ts', status: 'declined', output: '', files: [{ path: 'b.ts', kind: 'update', diff: '' }] },
  { kind: 'assistant', id: '4', text: 'Usei o peso.' },
  { kind: 'notice', id: '5', tone: 'info', text: 'x' },
];
const session = { provider: 'claude', worktree: null, items } as unknown as SessionSnapshot;

describe('passagem entre agentes', () => {
  it('leva o pedido, a última resposta e só o que foi mesmo editado', () => {
    const prompt = handoffPrompt(session, 'review');
    expect(prompt).toContain('outro agente, o Claude');
    expect(prompt).toContain('Não altere nenhum arquivo');
    expect(prompt).toContain('1. Corrija o frete');
    expect(prompt).toContain('Usei o peso.');
    expect(prompt).toContain('- a.ts');
    expect(prompt).not.toContain('b.ts');
    expect(prompt).toContain('git diff HEAD');
  });

  it('em uma cópia, compara com a branch de origem', () => {
    const worktree = { base: 'main' } as SessionSnapshot['worktree'];
    expect(handoffPrompt({ ...session, worktree }, 'continue')).toContain('git diff --merge-base main');
  });

  it('limita textos muito longos', () => {
    const long = { ...session, items: [{ kind: 'user', id: '1', text: 'x'.repeat(50_000) }] } as SessionSnapshot;
    expect(handoffPrompt(long, 'continue').length).toBeLessThan(4000);
  });

  it('devolve a revisão para quem fez o trabalho', () => {
    expect(reviewReply({ ...session, provider: 'codex' })).toMatch(/^O Codex revisou[\s\S]*Usei o peso\.[\s\S]*diga se procede/);
  });
});
