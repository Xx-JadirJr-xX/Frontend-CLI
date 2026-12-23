import type { Decision, FileChange, PendingRequest, Question, RequestAnswer } from '@platform/shared/session';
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

const decision = (answer: RequestAnswer): Decision => (answer.kind === 'decision' ? answer.decision : 'deny');

const ALL_DECISIONS: Decision[] = ['allow', 'allow-session', 'deny'];
const REPLIES: Record<Decision, string[]> = { allow: ['accept'], 'allow-session': ['acceptForSession'], deny: ['decline', 'cancel'] };

interface Permissions {
  network?: { enabled: boolean | null } | null;
  fileSystem?: { read?: string[] | null; write?: string[] | null; entries?: unknown[] } | null;
}

function describePermissions(permissions: Permissions | null | undefined): string[] {
  const { network, fileSystem } = permissions ?? {};
  return [
    ...(network?.enabled ? ['Acesso à rede'] : []),
    ...(fileSystem?.read ?? []).map((path) => `Leitura de ${path}`),
    ...(fileSystem?.write ?? []).map((path) => `Escrita em ${path}`),
    // The newer form of the same information. Shown as sent when it says something the lists do not.
    ...(fileSystem?.read || fileSystem?.write ? [] : (fileSystem?.entries ?? []).map((entry) => `Arquivos: ${JSON.stringify(entry)}`)),
  ];
}

/** The server may restrict the answers to a request. Without a list, all of them are valid. */
function offered(available: unknown): { decisions: Decision[]; reply: (choice: Decision) => string } {
  const list = Array.isArray(available) ? available.filter((entry) => typeof entry === 'string') : null;
  const pick = (choice: Decision) => (list ? REPLIES[choice].find((value) => list.includes(value)) : REPLIES[choice][0]);
  return {
    // Refusing is always offered: an agent the user cannot stop is worse than a protocol error.
    decisions: ALL_DECISIONS.filter((choice) => choice === 'deny' || pick(choice)),
    reply: (choice) => pick(choice) ?? 'cancel',
  };
}

/** Translates a request from Codex. Returns null for methods this app does not support. */
export function mapRequest(id: string, method: string, params: Params, filesOf: (itemId: string) => FileChange[]): CodexRequest | null {
  const reason = text(params.reason);

  switch (method) {
    case 'item/commandExecution/requestApproval': {
      const { decisions, reply } = offered(params.availableDecisions);
      const network = params.networkApprovalContext as { host: string; protocol: string } | null | undefined;
      const command = text(params.command);
      return {
        request: {
          id,
          reason,
          kind: 'command',
          command: command ? unwrapCommand(command) : '',
          input: params.kind === 'writeStdin',
          decisions,
          grants: [
            ...(network ? [`Conexão ${network.protocol} com ${network.host}`] : []),
            ...describePermissions(params.additionalPermissions as Permissions),
          ],
        },
        respond: (answer) => ({ decision: reply(decision(answer)) }),
      };
    }
    case 'item/fileChange/requestApproval': {
      const { decisions, reply } = offered(null);
      const root = text(params.grantRoot);
      return {
        request: { id, reason, kind: 'files', files: filesOf(String(params.itemId)), decisions, grants: root ? [`Escrita em ${root} até o fim da conversa`] : [] },
        respond: (answer) => ({ decision: reply(decision(answer)) }),
      };
    }
    case 'item/permissions/requestApproval':
      return {
        request: {
          id,
          reason,
          kind: 'tool',
          title: 'Permissão adicional',
          detail: '',
          decisions: ALL_DECISIONS,
          grants: describePermissions(params.permissions as Permissions),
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
          decisions: ['allow', 'deny'],
          grants: [],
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
