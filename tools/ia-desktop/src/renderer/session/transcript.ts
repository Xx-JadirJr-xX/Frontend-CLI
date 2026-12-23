import type { Attachment, TimelineItem, ToolItem } from '@platform/shared/session';

/** About 30 thousand tokens: enough for long work, and a small part of what the models take. */
export const MAX_TRANSCRIPT = 120_000;
/** One huge message must not push all the others out. */
const MAX_MESSAGE = 12_000;
const MAX_PICTURES = 6;

const RESULT: Record<ToolItem['status'], string> = { running: ' (em andamento)', ok: '', failed: ' (falhou)', declined: ' (recusado pelo usuário)', stopped: ' (interrompido)' };

const clip = (text: string, limit: number) => (text.length <= limit ? text : `${text.slice(0, limit).trimEnd()}\n[mensagem cortada]`);

/** What was done, but not what came out of it: the other agent can look at the files and run things again. */
const describeTool = ({ tool, title, status, files }: ToolItem) => {
  const what = tool === 'edit' ? `Editou ${files.map(({ path }) => path).join(', ') || title}` : tool === 'command' ? `Executou: ${title.split('\n')[0]}` : title.split('\n')[0]!;
  return `- ${clip(what, 300)}${RESULT[status]}`;
};

/** A conversation that was itself handed over begins with the one before it, which goes on as separate turns. */
function inherited(text: string): string[] | null {
  const previous = /<conversa>\n([\s\S]*)\n<\/conversa>/.exec(text)?.[1];
  return previous?.split(/\n\n(?=\[(?:Usuário|Claude|Codex|Ações do (?:Claude|Codex)|\d+ trechos? intermediários? omitidos?)\](?:\n|$))/) ?? null;
}

/** Pictures of the conversation, the latest ones when there are many. */
export function pictures(items: TimelineItem[]): Attachment[] {
  return items.flatMap((item) => (item.kind === 'user' ? (item.attachments ?? []).filter(({ kind }) => kind === 'image') : [])).slice(-MAX_PICTURES);
}

/** The conversation as text, for an agent that was not in it. `sent` are the pictures that go along. */
export function transcript(items: TimelineItem[], author: string, { limit = MAX_TRANSCRIPT, sent = new Set<string>() } = {}): string {
  const parts: string[] = [];
  let actions: string[] = [];
  const flush = () => {
    // Reading files is noise: only the last few of a long run say something.
    if (actions.length) parts.push(`[Ações do ${author}]\n${actions.length > 15 ? `- (${actions.length - 15} ações anteriores omitidas)\n` : ''}${actions.slice(-15).join('\n')}`);
    actions = [];
  };
  for (const item of items) {
    if (item.kind === 'tool') {
      if (item.tool === 'edit' || item.tool === 'command') actions.push(describeTool(item));
      continue;
    }
    if (item.kind !== 'user' && item.kind !== 'assistant') continue;
    const names = item.kind === 'user' ? (item.attachments ?? []).map(({ id, name, kind, path }) => (kind === 'file' ? path : `${name} (${sent.has(id) ? 'imagem junto desta mensagem' : 'imagem não disponível'})`)) : [];
    const attached = names.length ? `\n[Anexos: ${names.join(', ')}]` : '';
    if (!item.text.trim() && !attached) continue;
    flush();
    const before = item.kind === 'user' ? inherited(item.text) : null;
    if (before) {
      parts.push(...before);
      continue;
    }
    parts.push(`[${item.kind === 'user' ? 'Usuário' : author}]\n${clip(item.text.trim(), MAX_MESSAGE)}${attached}`);
  }
  flush();
  // The first request says what it is all about, and the end is where the work stands.
  const [first = '', ...rest] = parts;
  let size = first.length;
  let from = rest.length;
  while (from > 0 && size + rest[from - 1]!.length <= limit) size += rest[--from]!.length;
  return [first, ...(from > 0 ? [`[${from} ${from === 1 ? 'trecho intermediário omitido' : 'trechos intermediários omitidos'}]`] : []), ...rest.slice(from)].join('\n\n');
}
