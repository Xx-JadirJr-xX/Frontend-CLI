import { randomUUID } from 'node:crypto';
import type { CanUseTool, PermissionResult } from '@anthropic-ai/claude-agent-sdk';
import type { PendingRequest, Question, RequestAnswer } from '@shared/session';
import { claudeFileChange } from '../diff';
import { describeTool } from './mapper';

type Input = Record<string, unknown>;

interface RawQuestion {
  question: string;
  header: string;
  options: { label: string; description: string }[];
  multiSelect?: boolean;
}

export function buildRequest(id: string, tool: string, input: Input, reason: string | null, canAllowSession: boolean): PendingRequest {
  if (tool === 'AskUserQuestion') {
    const questions = (input.questions as RawQuestion[]).map(
      (raw): Question => ({
        id: raw.question,
        header: raw.header,
        text: raw.question,
        options: raw.options.map(({ label, description }) => ({ label, description })),
        multiple: raw.multiSelect === true,
        allowOther: true,
        secret: false,
      }),
    );
    return { id, reason, kind: 'question', questions };
  }
  if (tool === 'ExitPlanMode') return { id, reason, kind: 'plan', plan: typeof input.plan === 'string' ? input.plan : '' };
  if (tool === 'Bash' || tool === 'PowerShell') {
    const description = typeof input.description === 'string' ? input.description : null;
    return { id, reason: reason ?? description, kind: 'command', command: String(input.command ?? ''), cwd: null, canAllowSession };
  }
  const change = claudeFileChange(tool, input);
  if (change) return { id, reason, kind: 'files', files: [change], canAllowSession };
  return {
    id,
    reason,
    kind: 'tool',
    title: `${tool}: ${describeTool(tool, input)}`,
    detail: JSON.stringify(input, null, 2),
    canAllowSession,
  };
}

type Suggestions = NonNullable<Parameters<CanUseTool>[2]['suggestions']>;

export function buildResult(answer: RequestAnswer, input: Input, suggestions: Suggestions): PermissionResult {
  if (answer.kind === 'answers') {
    const answers = Object.fromEntries(Object.entries(answer.answers).map(([id, values]) => [id, values.join(', ')]));
    return { behavior: 'allow', updatedInput: { ...input, answers } };
  }
  if (answer.decision === 'deny') {
    return { behavior: 'deny', message: answer.message?.trim() || 'O usuário recusou esta ação.' };
  }
  return {
    behavior: 'allow',
    updatedInput: input,
    // "Allow in this session" must never write to the user's settings files.
    ...(answer.decision === 'allow-session' && {
      updatedPermissions: suggestions.map((suggestion) => ({ ...suggestion, destination: 'session' as const })),
    }),
  };
}

interface Waiting {
  input: Input;
  suggestions: Suggestions;
  resolve: (result: PermissionResult) => void;
  request: PendingRequest;
}

/** Holds the agent until the user answers. */
export class PermissionGate {
  private readonly waiting = new Map<string, Waiting>();

  constructor(
    private readonly open: (request: PendingRequest) => void,
    private readonly closed: (id: string) => void,
  ) {}

  readonly canUseTool: CanUseTool = (tool, input, { signal, suggestions = [], decisionReason }) => {
    const id = randomUUID();
    const request = buildRequest(id, tool, input, decisionReason ?? null, suggestions.length > 0);
    return new Promise((resolve) => {
      if (signal.aborted) {
        resolve({ behavior: 'deny', message: 'Interrompido.' });
        return;
      }
      this.waiting.set(id, { input, suggestions, resolve, request });
      signal.addEventListener('abort', () => this.settle(id, { behavior: 'deny', message: 'Interrompido.' }), { once: true });
      this.open(request);
    });
  };

  /** Returns the request that was answered, or null when it no longer exists. */
  answer(id: string, answer: RequestAnswer): PendingRequest | null {
    const entry = this.waiting.get(id);
    if (!entry) return null;
    this.settle(id, buildResult(answer, entry.input, entry.suggestions));
    return entry.request;
  }

  cancelAll(): void {
    for (const id of [...this.waiting.keys()]) this.settle(id, { behavior: 'deny', message: 'Interrompido.' });
  }

  private settle(id: string, result: PermissionResult): void {
    const entry = this.waiting.get(id);
    if (!entry) return;
    this.waiting.delete(id);
    entry.resolve(result);
    this.closed(id);
  }
}
