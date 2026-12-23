import type { FileChange, PendingRequest, Question, RequestAnswer } from '@shared/session';
import { unwrapCommand } from './mapper';
import type { Params } from './rpc';

interface RawQuestion {
  id: string;
  header: string;
  question: string;
  isOther: boolean;
  isSecret: boolean;
  options: { label: string; description: string }[] | null;
}

const text = (value: unknown): string | null => (typeof value === 'string' && value ? value : null);

export interface CodexRequest {
  request: PendingRequest;
  /** Builds the protocol response for the user's answer. */
  respond: (answer: RequestAnswer) => unknown;
}

const decision = (answer: RequestAnswer): 'allow' | 'allow-session' | 'deny' =>
  answer.kind === 'decision' ? answer.decision : 'deny';

/** Translates a request from Codex. Returns null for methods this app does not support. */
export function mapRequest(id: string, method: string, params: Params, filesOf: (itemId: string) => FileChange[]): CodexRequest | null {
  const reason = text(params.reason);
  const approval = (answer: RequestAnswer) => ({
    decision: { allow: 'accept', 'allow-session': 'acceptForSession', deny: 'decline' }[decision(answer)],
  });

  switch (method) {
    case 'item/commandExecution/requestApproval':
      return {
        request: {
          id,
          reason,
          kind: 'command',
          command: unwrapCommand(text(params.command) ?? 'Acesso à rede'),
          cwd: text(params.cwd),
          canAllowSession: true,
        },
        respond: approval,
      };
    case 'item/fileChange/requestApproval':
      return {
        request: { id, reason, kind: 'files', files: filesOf(String(params.itemId)), canAllowSession: true },
        respond: approval,
      };
    case 'item/permissions/requestApproval':
      return {
        request: {
          id,
          reason,
          kind: 'tool',
          title: 'Permissão adicional',
          detail: JSON.stringify(params.permissions, null, 2),
          canAllowSession: true,
        },
        respond: (answer) => {
          const choice = decision(answer);
          const asked = (params.permissions ?? {}) as Params;
          const granted = Object.fromEntries(Object.entries(asked).filter(([, value]) => value !== null));
          return { permissions: choice === 'deny' ? {} : granted, scope: choice === 'allow-session' ? 'session' : 'turn' };
        },
      };
    case 'item/tool/requestUserInput': {
      const questions = (params.questions as RawQuestion[]).map(
        (raw): Question => ({
          id: raw.id,
          header: raw.header,
          text: raw.question,
          options: raw.options ?? [],
          multiple: false,
          allowOther: raw.isOther || !raw.options?.length,
          secret: raw.isSecret,
        }),
      );
      return {
        request: { id, reason: null, kind: 'question', questions },
        respond: (answer) => ({
          answers: Object.fromEntries(
            Object.entries(answer.kind === 'answers' ? answer.answers : {}).map(([key, answers]) => [key, { answers }]),
          ),
        }),
      };
    }
    case 'mcpServer/elicitation/request': {
      const schema = params.requestedSchema as { required?: string[]; properties?: Params } | undefined;
      // A form with fields would need its own editor; a plain confirmation does not.
      if (params.mode === 'url' || Object.keys(schema?.properties ?? {}).length > 0) return null;
      return {
        request: {
          id,
          reason: null,
          kind: 'tool',
          title: `Confirmação de ${String(params.serverName)}`,
          detail: String(params.message ?? ''),
          canAllowSession: false,
        },
        respond: (answer) =>
          decision(answer) === 'deny'
            ? { action: 'decline', content: null, _meta: null }
            : { action: 'accept', content: {}, _meta: null },
      };
    }
    default:
      return null;
  }
}
