import { PROVIDERS } from '@platform/shared/provider';
import type { SessionSnapshot } from '@platform/shared/session';
import { transcript } from './transcript';

export type HandoffKind = 'review' | 'continue';

const clip = (text: string, limit: number) => (text.length <= limit ? text : `${text.slice(0, limit).trimEnd()}\n[cortado]`);

export function lastAnswer({ items }: Pick<SessionSnapshot, 'items'>): string {
  const item = items.findLast((entry) => entry.kind === 'assistant' && entry.text.trim() !== '');
  return item?.kind === 'assistant' ? item.text.trim() : '';
}

/**
 * What the other agent needs to take over. The CLIs cannot read each other's
 * conversations, but both can read the folder, so the diff is not copied here.
 * To continue, the agent gets the whole conversation. A reviewer gets only what was
 * asked and answered: the reasons of the author would make it see the work as they do.
 */
export function handoffPrompt(session: SessionSnapshot, kind: HandoffKind, sent = new Set<string>()): string {
  const author = PROVIDERS[session.provider].name;
  const base = session.worktree?.base;
  const compare = base ? `\`git diff --merge-base ${base}\` e \`git status\`` : '`git diff HEAD` e `git status`';
  if (kind === 'continue') {
    const steps = session.plan.map(({ text, status }) => `- [${status === 'done' ? 'x' : ' '}] ${text}`);
    return [
      `Você vai continuar nesta pasta uma conversa que o usuário tinha com outro agente, o ${author}. Tudo o que foi dito está abaixo. Considere como suas as decisões tomadas ali e as preferências do usuário.`,
      `<conversa>\n${transcript(session.items, author, { sent })}\n</conversa>`,
      ...(steps.length ? [`## Etapas do plano\n${steps.join('\n')}`] : []),
      `Confira o estado atual com ${compare} antes de agir. Se a última resposta deixou algo pendente, continue daí. Se não, diga em uma frase que está pronto e espere o próximo pedido.`,
    ].join('\n\n');
  }
  const requests = session.items.flatMap((item) => (item.kind === 'user' ? [clip(item.text, 2000)] : [])).slice(-8);
  const files = [...new Set(session.items.flatMap((item) => (item.kind === 'tool' && item.status === 'ok' ? item.files.map(({ path }) => path) : [])))];
  return [
    `Revise o trabalho que outro agente, o ${author}, fez nesta pasta. Não altere nenhum arquivo.`,
    `## Pedidos do usuário\n${requests.map((text, index) => `${index + 1}. ${text}`).join('\n')}`,
    `## Última resposta do ${author}\n${clip(lastAnswer(session), 8000) || 'Nenhuma.'}`,
    ...(files.length ? [`## Arquivos que ele editou\n${files.map((path) => `- ${path}`).join('\n')}`] : []),
    `Leia as alterações com ${compare}, incluindo os arquivos novos, e o código ao redor. Aponte só problemas reais, do mais grave ao menos grave, cada um com arquivo, linha, o que acontece e em que situação. Se não houver nenhum, diga isso.`,
  ].join('\n\n');
}

/** Brings the review back to the agent that did the work. */
export function reviewReply(review: SessionSnapshot): string {
  return `O ${PROVIDERS[review.provider].name} revisou o seu trabalho:\n\n${lastAnswer(review)}\n\nAnalise cada ponto, diga se procede e corrija só o que fizer sentido.`;
}
