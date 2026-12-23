import { ask } from '@platform/main/ask';
import type { AgentProvider } from '@platform/main/providers/types';
import type { AiChoice } from '@tool/shared/suite';
import type { Reading } from './answers';
import { repairPrompt } from './prompts';

/** The AI answered, but with nothing that could be used. What it said is kept for the user to see. */
export class UselessAnswer extends Error {
  constructor(
    readonly answer: string,
    reason: string,
  ) {
    super(`A resposta da IA veio fora do formato, mesmo depois de um pedido de correção. ${reason}`);
  }
}

interface Request<T> {
  provider: AgentProvider;
  ai: AiChoice;
  cwd: string;
  prompt: string;
  read: (answer: string) => Reading<T>;
  signal: AbortSignal;
  onText: (text: string) => void;
  /** When it has to be asked again. */
  onRepair: () => void;
}

/** One question whose answer has to have a format. Asks for a correction once, and then keeps what can be used. */
export async function request<T>({ provider, ai: { model, effort }, cwd, prompt, read, signal, onText, onRepair }: Request<T>): Promise<Reading<T>> {
  const answerTo = async (text: string) => (await ask(provider, { cwd, prompt: text, settings: { model, effort, permission: 'plan' }, signal, onText })).text;
  const attempt = (answer: string) => {
    try {
      return { reading: read(answer), reason: '' };
    } catch (error) {
      return { reading: null, reason: (error as Error).message };
    }
  };
  const first = await answerTo(prompt);
  const before = attempt(first);
  if (before.reading && !before.reading.problems.length) return before.reading;
  onRepair();
  let second: string;
  try {
    second = await answerTo(repairPrompt(prompt, first, before.reading?.problems ?? [before.reason]));
  } catch (error) {
    // The first answer had something good, and that is not lost because of the second.
    if (before.reading && !signal.aborted) return before.reading;
    throw error;
  }
  const after = attempt(second);
  if (after.reading && (!before.reading || after.reading.count >= before.reading.count)) return after.reading;
  if (before.reading) return before.reading;
  throw new UselessAnswer(second || first, after.reason);
}
