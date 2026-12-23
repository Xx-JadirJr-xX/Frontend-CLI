import { PROVIDERS } from '@shared/provider';
import type { SessionSnapshot } from '@shared/session';

export type HandoffKind = 'review' | 'continue';

const clip = (text: string, limit: number) => (text.length <= limit ? text : `${text.slice(0, limit).trimEnd()}\n[cortado]`);

export function lastAnswer({ items }: Pick<SessionSnapshot, 'items'>): string {
  const item = items.findLast((entry) => entry.kind === 'assistant' && entry.text.trim() !== '');
  return item?.kind === 'assistant' ? item.text.trim() : '';
}

/**
 * What the other agent needs to take over. The CLIs cannot read each other's
 * conversations, but both can read the folder, so the diff is not copied here.
 */
export function handoffPrompt(session: SessionSnapshot, kind: HandoffKind): string {
  const author = PROVIDERS[session.provider].name;
  const requests = session.items.flatMap((item) => (item.kind === 'user' ? [clip(item.text, 2000)] : [])).slice(-8);
  const files = [...new Set(session.items.flatMap((item) => (item.kind === 'tool' && item.status === 'ok' ? item.files.map(({ path }) => path) : [])))];
  const base = session.worktree?.base;
  const compare = base ? `\`git diff --merge-base ${base}\` e \`git status\`` : '`git diff HEAD` e `git status`';
  const intro =
    kind === 'review'
      ? `Revise o trabalho que outro agente, o ${author}, fez nesta pasta. Não altere nenhum arquivo.`
      : `Continue nesta pasta o trabalho que outro agente, o ${author}, começou.`;
  const outro =
    kind === 'review'
      ? `Leia as alterações com ${compare}, incluindo os arquivos novos, e o código ao redor. Aponte só problemas reais, do mais grave ao menos grave, cada um com arquivo, linha, o que acontece e em que situação. Se não houver nenhum, diga isso.`
      : `Confira o estado atual com ${compare} antes de agir. Se a última resposta deixou algo pendente, comece por isso.`;
  return [
    intro,
    `## Pedidos do usuário\n${requests.map((text, index) => `${index + 1}. ${text}`).join('\n')}`,
    `## Última resposta do ${author}\n${clip(lastAnswer(session), 8000) || 'Nenhuma.'}`,
    ...(files.length ? [`## Arquivos que ele editou\n${files.map((path) => `- ${path}`).join('\n')}`] : []),
    outro,
  ].join('\n\n');
}

/** Brings the review back to the agent that did the work. */
export function reviewReply(review: SessionSnapshot): string {
  return `O ${PROVIDERS[review.provider].name} revisou o seu trabalho:\n\n${lastAnswer(review)}\n\nAnalise cada ponto, diga se procede e corrija só o que fizer sentido.`;
}
