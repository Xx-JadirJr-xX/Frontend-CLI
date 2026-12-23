import { describe, expect, it } from 'vitest';
import { conflictPrompt } from '@tools/ia-desktop/renderer/git/conflictPrompt';

describe('pedido de ajuda à IA', () => {
  const conflicts = [{ path: 'a.ts', ours: true, theirs: true }];

  it('explica os lados conforme a operação e deixa a conclusão com o usuário', () => {
    const prompt = conflictPrompt({ operation: 'rebase', conflicts });
    expect(prompt).toContain('- a.ts');
    // In a rebase the upper side is the destination, not the user's work.
    expect(prompt).toContain('(<<<<<<<) é "Branch de destino"');
    expect(prompt).toContain('Não rode git add');
    expect(conflictPrompt({ operation: null, conflicts })).toContain('Alterações guardadas');
  });
});
