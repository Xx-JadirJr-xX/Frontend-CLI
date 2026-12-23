import { describe, expect, it } from 'vitest';
import type { SessionSnapshot, TimelineItem } from '@platform/shared/session';
import { handoffPrompt, reviewReply } from '@tools/ia-desktop/renderer/session/handoff';
import { pictures, transcript } from '@tools/ia-desktop/renderer/session/transcript';

const items: TimelineItem[] = [
  { kind: 'user', id: '1', text: 'Corrija o frete' },
  { kind: 'tool', id: '2', tool: 'edit', title: 'a.ts', status: 'ok', output: '', files: [{ path: 'a.ts', kind: 'update', diff: '' }] },
  { kind: 'tool', id: '3', tool: 'edit', title: 'b.ts', status: 'declined', output: '', files: [{ path: 'b.ts', kind: 'update', diff: '' }] },
  { kind: 'assistant', id: '4', text: 'Usei o peso.' },
  { kind: 'notice', id: '5', tone: 'info', text: 'x' },
];
const session = { provider: 'claude', worktree: null, plan: [], items } as unknown as SessionSnapshot;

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

  it('para continuar, leva a conversa inteira, com o que foi feito e recusado', () => {
    const plan = [{ text: 'Testar', status: 'done' as const }, { text: 'Publicar', status: 'pending' as const }];
    const more: TimelineItem[] = [...items, { kind: 'user', id: '6', text: 'Não use a biblioteca X' }, { kind: 'assistant', id: '7', text: 'Combinado.' }];
    const prompt = handoffPrompt({ ...session, items: more, plan }, 'continue');
    const order = ['[Usuário]\nCorrija o frete', '- Editou a.ts', '- Editou b.ts (recusado pelo usuário)', '[Claude]\nUsei o peso.', 'Não use a biblioteca X', 'Combinado.', '- [x] Testar', '- [ ] Publicar'];
    const positions = order.map((text) => prompt.indexOf(text));
    expect(positions).not.toContain(-1);
    expect(positions).toEqual([...positions].sort((a, b) => a - b));
  });

  it('em conversas enormes, mantém o primeiro pedido e o fim', () => {
    const many: TimelineItem[] = Array.from({ length: 100 }, (_, index) => ({ kind: 'user', id: `${index}`, text: `pedido ${index} ${'x'.repeat(900)}` }));
    const text = transcript(many, 'Claude', { limit: 10_000 });
    expect(text.length).toBeLessThan(10_500);
    expect(text).toContain('pedido 0 ');
    expect(text).toContain('pedido 99 ');
    expect(text).toContain('trechos intermediários omitidos');
    expect(transcript([{ kind: 'user', id: '1', text: 'x'.repeat(50_000) }], 'Claude').length).toBeLessThan(13_000);
  });

  it('ao trocar de IA outra vez, a conversa original não vira uma mensagem só', () => {
    const long: TimelineItem[] = Array.from({ length: 30 }, (_, index) => ({ kind: index % 2 ? 'assistant' : 'user', id: `${index}`, text: `fala ${index} ${'y'.repeat(900)}` }));
    const first = handoffPrompt({ ...session, items: long }, 'continue');
    const again: TimelineItem[] = [{ kind: 'user', id: 'a', text: first }, { kind: 'assistant', id: 'b', text: 'Pronto.' }, { kind: 'user', id: 'c', text: 'Siga.' }];
    const second = handoffPrompt({ ...session, provider: 'codex', items: again }, 'continue');
    expect(second).toContain('fala 0 ');
    expect(second).toContain('[Claude]\nfala 29 ');
    expect(second.indexOf('fala 29 ')).toBeLessThan(second.indexOf('[Codex]\nPronto.'));
    expect(second.match(/<conversa>/g)).toHaveLength(1);
  });

  it('diz quais imagens vão junto e quais se perderam', () => {
    const picture = (id: string) => ({ id, name: `${id}.png`, kind: 'image' as const, path: '' });
    const shown: TimelineItem[] = [{ kind: 'user', id: '1', text: 'Corrija isto', attachments: [picture('a'), picture('b')] }];
    expect(transcript(shown, 'Claude', { sent: new Set(['a']) })).toContain('[Anexos: a.png (imagem junto desta mensagem), b.png (imagem não disponível)]');
    expect(pictures(shown).map(({ id }) => id)).toEqual(['a', 'b']);
  });

  it('devolve a revisão para quem fez o trabalho', () => {
    expect(reviewReply({ ...session, provider: 'codex' })).toMatch(/^O Codex revisou[\s\S]*Usei o peso\.[\s\S]*diga se procede/);
  });
});
