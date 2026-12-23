import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AgentProvider, StartOptions } from '@platform/main/providers/types';
import type { ProviderId } from '@platform/shared/provider';
import type { Attachment, SessionEvent } from '@platform/shared/session';
import type { Answer, AnswerFacts, Comparison, Participant } from '@tool/shared/comparison';

export const participant = (provider: ProviderId, model: string, effort: string | null = null): Participant => ({ provider, model, modelName: `Modelo ${model}`, effort });

export const facts = (id: string, who: Participant, changes: Partial<AnswerFacts> = {}): AnswerFacts => ({ ...who, id, status: 'done', error: null, spent: { input: 100, cached: 0, output: 50, costUsd: null }, took: 1000, firstWord: 200, ...changes });
export const answer = (id: string, who: Participant, text: string, changes: Partial<Answer> = {}): Answer => ({ ...facts(id, who), text, ...changes });

export const comparison = (id: string, answers: Answer[], changes: Partial<Comparison> = {}): Comparison => ({ id, createdAt: 1_800_000_000_000, prompt: 'Explique o frete', kind: 'explain', attachments: [], answers, verdict: { winner: null, note: '' }, judgements: [], ...changes });

export interface Asked {
  options: StartOptions;
  prompt: string;
  attachments: Attachment[];
  emit: (event: SessionEvent) => void;
}

/** An AI that does what `play` says, for each question it gets. */
export function fakeProvider(id: ProviderId, play: (asked: Asked) => void | Promise<void>) {
  const asked: Asked[] = [];
  const provider = {
    id,
    async start(options: StartOptions) {
      return {
        async send(prompt: string, attachments: Attachment[]) {
          const question = { options, prompt, attachments, emit: options.emit };
          asked.push(question);
          setTimeout(() => void play(question), 0);
        },
        answer() {},
        async interrupt() {},
        async updateSettings() {},
        async close() {},
      };
    },
  } as unknown as AgentProvider;
  return { provider, asked };
}

export const usage = (output: number, costUsd: number | null = null): SessionEvent => ({ type: 'usage', usage: { input: 1000, cached: 100, output, contextUsed: null, contextWindow: null, costUsd } });

export function say({ emit }: Asked, text: string, output = 10, costUsd: number | null = null): void {
  emit({ type: 'text', id: 'a', delta: text });
  emit(usage(output, costUsd));
  emit({ type: 'turn-ended' });
}

export function temporary() {
  const folder = mkdtempSync(join(tmpdir(), 'ai-compare-'));
  return { folder, remove: () => rmSync(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }) };
}
