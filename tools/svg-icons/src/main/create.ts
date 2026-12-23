import { ask, type Question } from '@platform/main/ask';
import type { AgentProvider } from '@platform/main/providers/types';
import type { ProviderId } from '@platform/shared/provider';
import type { Attachment } from '@platform/shared/session';
import type { Ai, CreateRequest, Creation, DrawingSummary } from '@tool/shared/drawing';
import { MAX_NAME } from '@tool/shared/drawing';
import { adjustPrompt, createPrompt, drawingsIn, readAnswer } from './ai';
import type { Library } from './library';

interface Services {
  providers: Record<ProviderId, AgentProvider>;
  library: Library;
  /** An empty folder. The AI finds nothing of the user in it. */
  cwd: string;
  onVariation: (job: string, drawing: DrawingSummary) => void;
}

export const CANCELLED = 'Cancelado.';

/** The questions to the AIs, each with a name the page gave it so that it can be stopped. */
export class Creator {
  private readonly jobs = new Map<string, AbortController>();

  constructor(private readonly services: Services) {}

  cancel(job: string): void {
    this.jobs.get(job)?.abort(new Error(CANCELLED));
  }

  cancelAll(): void {
    for (const job of this.jobs.keys()) this.cancel(job);
  }

  private async ask(job: string, { provider, model, effort }: Ai, question: Pick<Question, 'prompt' | 'attachments' | 'onText'>): Promise<string> {
    if (this.jobs.has(job)) throw new Error('Este pedido já está em andamento.');
    const controller = new AbortController();
    this.jobs.set(job, controller);
    try {
      const { text } = await ask(this.services.providers[provider], { ...question, cwd: this.services.cwd, tools: false, settings: { model, effort }, signal: controller.signal });
      return text;
    } finally {
      this.jobs.delete(job);
    }
  }

  async create(job: string, request: CreateRequest, ai: Ai, attachments: Attachment[], like: string | null): Promise<Creation> {
    const { library, onVariation } = this.services;
    let creation: { id: string; createdAt: number } | null = null;
    const drawings: DrawingSummary[] = [];
    let read = 0;
    let problem: string | null = null;
    // Each one is kept as soon as it is complete: what was paid for is not lost if the rest fails.
    const take = (answer: string) => {
      for (const text of drawingsIn(answer).slice(read)) {
        read += 1;
        if (drawings.length === request.variations) return;
        try {
          const { title, svg } = readAnswer(text);
          creation ??= library.addCreation(request);
          const name = (title ?? request.description).slice(0, MAX_NAME).trim();
          const drawing = library.add({ name, svg, prompt: request.description, creation: creation.id, kept: false, label: 'Criado pela IA' });
          drawings.push(drawing);
          onVariation(job, drawing);
        } catch (error) {
          problem = error instanceof Error ? error.message : String(error);
        }
      }
    };
    try {
      take(await this.ask(job, ai, { prompt: createPrompt(request, like), attachments, onText: take }));
    } catch (error) {
      if (!creation) throw error;
    }
    if (!creation) throw new Error(problem ? `A IA respondeu com um desenho que não pode ser lido. ${problem}` : 'A IA respondeu sem nenhum desenho. Tente descrever de outro jeito.');
    return { ...(creation as { id: string; createdAt: number }), request, drawings };
  }

  async adjust(job: string, svg: string, request: string, ai: Ai): Promise<string> {
    const answer = await this.ask(job, ai, { prompt: adjustPrompt(svg, request) });
    const text = drawingsIn(answer)[0];
    if (!text) throw new Error('A IA respondeu sem o desenho. Tente pedir de outro jeito.');
    try {
      return readAnswer(text).svg;
    } catch (error) {
      throw new Error(`A IA respondeu com um desenho que não pode ser lido. ${error instanceof Error ? error.message : ''}`.trim());
    }
  }
}
